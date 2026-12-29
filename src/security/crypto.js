/**
 * Local Encryption Layer (Web Crypto API, zero dependencies, fully offline)
 *
 * HONEST THREAT MODEL:
 * This module protects locally stored data (settings, saved games, progress)
 * against casual inspection (e.g., opening DevTools / browsing storage files)
 * and accidental or naive tampering (via AES-GCM 256 authenticated encryption).
 *
 * It is NOT protection against an attacker who can read the application source
 * code, execute scripts in the same origin (XSS), or control the user's device
 * and browser profile. Do not treat client-side encryption as unbreakable or
 * as a substitute for server-side security.
 *
 * Pure cryptography helpers in this module have no DOM or app-specific logic
 * and work in both modern browsers and Node.js 20+.
 */

const STORAGE_PREFIX = 'chess.v1.';
const IDB_NAME = 'royal-chess-crypto';
const IDB_VERSION = 1;
const IDB_STORE = 'keys';
const DEVICE_KEY_ID = 'device-aes-gcm-v1';

const ALG_NAME = 'AES-GCM';
const ALG_LABEL = 'AES-GCM-256';
const ENVELOPE_VERSION = 1;
const KEY_LENGTH_BITS = 256;
const IV_BYTES = 12;
const SALT_BYTES = 16;
const PBKDF2_ITERATIONS = 310000;
const PLAIN_MARKER = '__plain';
const WRITE_DEBOUNCE_MS = 80;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * Typed error thrown by cryptographic operations.
 */
export class CryptoError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {unknown} [cause]
   */
  constructor(code, message, cause) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'CryptoError';
    this.code = code;
  }
}

/**
 * Returns true if the Web Crypto API (`crypto.subtle` and `getRandomValues`)
 * is available in the current runtime.
 * @returns {boolean}
 */
export function isCryptoAvailable() {
  const c = globalThis.crypto;
  return Boolean(c && c.subtle && typeof c.getRandomValues === 'function');
}

function requireSubtle() {
  if (!isCryptoAvailable()) {
    throw new CryptoError(
      'UNAVAILABLE',
      'Web Crypto API is unavailable in this environment.'
    );
  }
  return globalThis.crypto.subtle;
}

/**
 * Encode bytes to base64 without stack overflow on larger buffers.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return globalThis.btoa(binary);
}

/**
 * Decode a base64 string into Uint8Array, throwing CryptoError on malformed input.
 * @param {string} b64
 * @returns {Uint8Array}
 */
function base64ToBytes(b64) {
  if (typeof b64 !== 'string' || b64.length === 0) {
    throw new CryptoError('INVALID_INPUT', 'Expected a non-empty base64 string.');
  }
  try {
    const binary = globalThis.atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch (err) {
    throw new CryptoError('INVALID_INPUT', 'Malformed base64 data.', err);
  }
}

function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function normalizeSalt(salt) {
  if (salt === undefined || salt === null) {
    return globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  }
  if (salt instanceof Uint8Array) {
    if (salt.byteLength === 0) {
      throw new CryptoError('INVALID_INPUT', 'Salt must not be empty.');
    }
    return salt;
  }
  if (salt instanceof ArrayBuffer) {
    if (salt.byteLength === 0) {
      throw new CryptoError('INVALID_INPUT', 'Salt must not be empty.');
    }
    return new Uint8Array(salt);
  }
  if (typeof salt === 'string') {
    return base64ToBytes(salt);
  }
  throw new CryptoError('INVALID_INPUT', 'Invalid salt format.');
}

function isCryptoKeyObject(value) {
  return (
    typeof CryptoKey !== 'undefined' &&
    value instanceof CryptoKey
  ) || (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof value.type === 'string' &&
    typeof value.algorithm === 'object'
  );
}

/**
 * Compute lowercase hexadecimal SHA-256 digest of a UTF-8 string.
 * @param {string} text
 * @returns {Promise<string>}
 */
export async function hashString(text) {
  const subtle = requireSubtle();
  if (typeof text !== 'string') {
    throw new CryptoError('INVALID_INPUT', 'hashString expects a string.');
  }
  const data = textEncoder.encode(text);
  const digest = await subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Derive an AES-GCM 256 CryptoKey from a passphrase using PBKDF2-SHA-256
 * with 310,000 iterations.
 *
 * @param {string} passphrase
 * @param {Uint8Array | ArrayBuffer | string} [salt] Optional salt (random 16-byte salt if omitted)
 * @returns {Promise<CryptoKey>}
 */
export async function deriveKey(passphrase, salt) {
  const subtle = requireSubtle();
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new CryptoError('INVALID_INPUT', 'Passphrase must be a non-empty string.');
  }
  const saltBytes = normalizeSalt(salt);
  try {
    const baseKey = await subtle.importKey(
      'raw',
      textEncoder.encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return await subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      baseKey,
      { name: ALG_NAME, length: KEY_LENGTH_BITS },
      false,
      ['encrypt', 'decrypt']
    );
  } catch (err) {
    if (err instanceof CryptoError) throw err;
    throw new CryptoError('KEY_DERIVATION_FAILED', 'Failed to derive encryption key.', err);
  }
}

/**
 * Encrypt any JSON-serializable payload with AES-GCM 256.
 * Always generates a fresh random 12-byte IV.
 *
 * @param {unknown} payload
 * @param {CryptoKey | string} keyOrPassphrase
 * @returns {Promise<{ v: 1, alg: 'AES-GCM-256', iv: string, ct: string, salt?: string }>}
 */
export async function encryptData(payload, keyOrPassphrase) {
  const subtle = requireSubtle();
  let key;
  let saltB64;

  if (typeof keyOrPassphrase === 'string') {
    const saltBytes = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    key = await deriveKey(keyOrPassphrase, saltBytes);
    saltB64 = bytesToBase64(saltBytes);
  } else if (isCryptoKeyObject(keyOrPassphrase)) {
    key = keyOrPassphrase;
  } else {
    throw new CryptoError(
      'INVALID_KEY',
      'encryptData requires a CryptoKey or non-empty passphrase string.'
    );
  }

  let serialized;
  try {
    serialized = JSON.stringify(payload);
    if (serialized === undefined) {
      throw new Error('Payload is not JSON-serializable.');
    }
  } catch (err) {
    throw new CryptoError('INVALID_INPUT', 'Payload could not be serialized to JSON.', err);
  }

  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  try {
    const cipherBuffer = await subtle.encrypt(
      { name: ALG_NAME, iv },
      key,
      textEncoder.encode(serialized)
    );
    const result = {
      v: ENVELOPE_VERSION,
      alg: ALG_LABEL,
      iv: bytesToBase64(iv),
      ct: bytesToBase64(new Uint8Array(cipherBuffer)),
    };
    if (saltB64 !== undefined) {
      result.salt = saltB64;
    }
    return result;
  } catch (err) {
    throw new CryptoError('ENCRYPT_FAILED', 'Failed to encrypt payload.', err);
  }
}

/**
 * Validate and check whether an arbitrary parsed value looks like a v1 cipher envelope.
 * @param {unknown} obj
 * @returns {boolean}
 */
function isCipherEnvelope(obj) {
  return (
    Boolean(obj) &&
    typeof obj === 'object' &&
    obj.v === ENVELOPE_VERSION &&
    obj.alg === ALG_LABEL &&
    typeof obj.iv === 'string' &&
    typeof obj.ct === 'string'
  );
}

/**
 * Decrypt an envelope produced by `encryptData`.
 * Throws a typed `CryptoError` on wrong key, tampering, or malformed input.
 *
 * @param {{ v: number, alg: string, iv: string, ct: string, salt?: string }} cipherObject
 * @param {CryptoKey | string} keyOrPassphrase
 * @returns {Promise<any>}
 */
export async function decryptData(cipherObject, keyOrPassphrase) {
  const subtle = requireSubtle();

  if (!cipherObject || typeof cipherObject !== 'object') {
    throw new CryptoError('INVALID_INPUT', 'Cipher object must be a non-null object.');
  }
  if (cipherObject.v !== ENVELOPE_VERSION || cipherObject.alg !== ALG_LABEL) {
    throw new CryptoError(
      'UNSUPPORTED_VERSION',
      'Unsupported cipher envelope version or algorithm.'
    );
  }
  const ivBytes = base64ToBytes(cipherObject.iv);
  if (ivBytes.byteLength !== IV_BYTES) {
    throw new CryptoError('INVALID_INPUT', 'Invalid IV length.');
  }
  const ctBytes = base64ToBytes(cipherObject.ct);
  if (ctBytes.byteLength === 0) {
    throw new CryptoError('INVALID_INPUT', 'Ciphertext must not be empty.');
  }

  let key;
  if (typeof keyOrPassphrase === 'string') {
    if (typeof cipherObject.salt !== 'string' || cipherObject.salt.length === 0) {
      throw new CryptoError(
        'MISSING_SALT',
        'Passphrase decryption requires a salt in the cipher envelope.'
      );
    }
    key = await deriveKey(keyOrPassphrase, base64ToBytes(cipherObject.salt));
  } else if (isCryptoKeyObject(keyOrPassphrase)) {
    key = keyOrPassphrase;
  } else {
    throw new CryptoError(
      'INVALID_KEY',
      'decryptData requires a CryptoKey or non-empty passphrase string.'
    );
  }

  let plainBuffer;
  try {
    plainBuffer = await subtle.decrypt(
      { name: ALG_NAME, iv: ivBytes },
      key,
      ctBytes
    );
  } catch (err) {
    throw new CryptoError(
      'DECRYPT_FAILED',
      'Decryption failed (wrong key or tampered ciphertext).',
      err
    );
  }

  try {
    return JSON.parse(textDecoder.decode(plainBuffer));
  } catch (err) {
    throw new CryptoError('INVALID_PAYLOAD', 'Decrypted data is not valid JSON.', err);
  }
}

/**
 * Generate an extractable random AES-GCM 256 session key for future phases
 * (e.g., encrypted match messages or room tokens).
 * @returns {Promise<CryptoKey>}
 */
export async function generateSessionKey() {
  const subtle = requireSubtle();
  return subtle.generateKey(
    { name: ALG_NAME, length: KEY_LENGTH_BITS },
    true,
    ['encrypt', 'decrypt']
  );
}

/**
 * Export an extractable AES-GCM CryptoKey as a base64 string.
 * @param {CryptoKey} key
 * @returns {Promise<string>}
 */
export async function exportKey(key) {
  const subtle = requireSubtle();
  if (!isCryptoKeyObject(key)) {
    throw new CryptoError('INVALID_KEY', 'exportKey requires a valid CryptoKey.');
  }
  try {
    const raw = await subtle.exportKey('raw', key);
    return bytesToBase64(new Uint8Array(raw));
  } catch (err) {
    throw new CryptoError('EXPORT_FAILED', 'Key is not extractable or could not be exported.', err);
  }
}

/**
 * Import a base64-encoded raw AES-GCM 256 key.
 * @param {string} base64Key
 * @param {{ extractable?: boolean }} [options]
 * @returns {Promise<CryptoKey>}
 */
export async function importKey(base64Key, options = {}) {
  const subtle = requireSubtle();
  const raw = base64ToBytes(base64Key);
  if (raw.byteLength !== KEY_LENGTH_BITS / 8) {
    throw new CryptoError('INVALID_KEY', 'Imported AES-GCM-256 key must be 32 bytes.');
  }
  try {
    return await subtle.importKey(
      'raw',
      raw,
      { name: ALG_NAME, length: KEY_LENGTH_BITS },
      Boolean(options.extractable),
      ['encrypt', 'decrypt']
    );
  } catch (err) {
    throw new CryptoError('IMPORT_FAILED', 'Failed to import raw AES-GCM key.', err);
  }
}

/* ============================================================
   IndexedDB-backed Non-Extractable Device Key
   ============================================================ */

let cachedDeviceKeyPromise = null;

function openKeyDatabase() {
  return new Promise((resolve, reject) => {
    const idb = globalThis.indexedDB;
    if (!idb) {
      reject(new CryptoError('STORAGE_UNAVAILABLE', 'IndexedDB is unavailable.'));
      return;
    }
    let request;
    try {
      request = idb.open(IDB_NAME, IDB_VERSION);
    } catch (err) {
      reject(new CryptoError('STORAGE_UNAVAILABLE', 'IndexedDB open failed.', err));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(new CryptoError('STORAGE_UNAVAILABLE', 'Failed to open key store.', request.error));
  });
}

function idbRead(db, key) {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

function idbWrite(db, key, value) {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Retrieve the device-bound NON-EXTRACTABLE AES-GCM 256 CryptoKey from IndexedDB,
 * generating and storing it on first run. No passphrase is ever hardcoded.
 * @returns {Promise<CryptoKey>}
 */
export function getDeviceKey() {
  if (cachedDeviceKeyPromise) return cachedDeviceKeyPromise;

  cachedDeviceKeyPromise = (async () => {
    const subtle = requireSubtle();
    const db = await openKeyDatabase();
    try {
      const existing = await idbRead(db, DEVICE_KEY_ID);
      if (isCryptoKeyObject(existing)) {
        return existing;
      }
      const created = await subtle.generateKey(
        { name: ALG_NAME, length: KEY_LENGTH_BITS },
        false, // Non-extractable device key
        ['encrypt', 'decrypt']
      );
      await idbWrite(db, DEVICE_KEY_ID, created);
      return created;
    } finally {
      db.close();
    }
  })().catch((err) => {
    cachedDeviceKeyPromise = null;
    if (err instanceof CryptoError) throw err;
    throw new CryptoError('STORAGE_UNAVAILABLE', 'Could not obtain device key.', err);
  });

  return cachedDeviceKeyPromise;
}

/* ============================================================
   secureStorage — Encrypted Cache-Backed Local Storage
   ============================================================ */

function cloneValue(value) {
  if (value === undefined) return undefined;
  try {
    return globalThis.structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value));
  }
}

function probeLocalStorage() {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return null;
    const probeKey = `${STORAGE_PREFIX}__probe__`;
    ls.setItem(probeKey, '1');
    ls.removeItem(probeKey);
    return ls;
  } catch {
    return null;
  }
}

const storageState = {
  initialized: false,
  encrypted: false,
  mode: 'uninitialized',
  ls: null,
  deviceKey: null,
  cache: new Map(),
  pending: new Map(),
  debounceTimer: null,
  flushChain: Promise.resolve(),
  listenersAttached: false,
};

function attachFlushListeners() {
  if (storageState.listenersAttached) return;
  if (typeof globalThis.addEventListener !== 'function') return;
  storageState.listenersAttached = true;

  globalThis.addEventListener('pagehide', () => {
    void secureStorage.flush();
  });

  if (typeof globalThis.document?.addEventListener === 'function') {
    globalThis.document.addEventListener('visibilitychange', () => {
      if (globalThis.document.visibilityState === 'hidden') {
        void secureStorage.flush();
      }
    });
  }
}

function scheduleFlush() {
  if (storageState.debounceTimer !== null) return;
  storageState.debounceTimer = globalThis.setTimeout(() => {
    storageState.debounceTimer = null;
    void secureStorage.flush();
  }, WRITE_DEBOUNCE_MS);
}

async function persistEntry(name, entry) {
  if (!storageState.ls) return;
  const fullKey = `${STORAGE_PREFIX}${name}`;

  if (entry.type === 'delete') {
    try {
      storageState.ls.removeItem(fullKey);
    } catch {
      // Ignore storage removal errors
    }
    return;
  }

  try {
    let rawToStore;
    if (storageState.encrypted && storageState.deviceKey) {
      const envelope = await encryptData(entry.value, storageState.deviceKey);
      rawToStore = JSON.stringify(envelope);
    } else {
      rawToStore = JSON.stringify({
        [PLAIN_MARKER]: true,
        v: ENVELOPE_VERSION,
        data: entry.value,
      });
    }
    storageState.ls.setItem(fullKey, rawToStore);
  } catch (err) {
    console.warn(`[secureStorage] Failed to persist "${name}".`, err);
  }
}

/**
 * High-level encrypted local storage with synchronous cached reads and
 * debounced asynchronous encrypted writes. Falls back honestly to plain mode
 * when Web Crypto or IndexedDB is unavailable, and to memory-only when
 * localStorage is unavailable.
 */
export const secureStorage = {
  /**
   * Initialize storage, obtain the device key if possible, decrypt all
   * namespaced entries into memory, and migrate legacy plaintext values.
   * @returns {Promise<{ encrypted: boolean, mode: string }>}
   */
  async init() {
    storageState.ls = probeLocalStorage();
    storageState.cache.clear();
    storageState.pending.clear();
    storageState.encrypted = false;
    storageState.deviceKey = null;

    if (isCryptoAvailable() && globalThis.indexedDB) {
      try {
        storageState.deviceKey = await getDeviceKey();
        storageState.encrypted = true;
      } catch (err) {
        console.warn('[secureStorage] Running in plain mode (key unavailable).', err);
      }
    }

    if (storageState.ls && storageState.encrypted) {
      storageState.mode = 'encrypted';
    } else if (storageState.ls && !storageState.encrypted) {
      storageState.mode = 'plain';
    } else if (!storageState.ls && storageState.encrypted) {
      storageState.mode = 'memory-encrypted';
    } else {
      storageState.mode = 'memory-plain';
    }

    const keysToMigrate = [];

    if (storageState.ls) {
      const namespacedKeys = [];
      for (let i = 0; i < storageState.ls.length; i += 1) {
        const k = storageState.ls.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) {
          namespacedKeys.push(k);
        }
      }

      for (const fullKey of namespacedKeys) {
        const name = fullKey.slice(STORAGE_PREFIX.length);
        let raw;
        try {
          raw = storageState.ls.getItem(fullKey);
        } catch {
          continue;
        }
        if (raw === null) continue;

        let parsed;
        let isJson = true;
        try {
          parsed = JSON.parse(raw);
        } catch {
          isJson = false;
          parsed = raw;
        }

        if (isJson && isCipherEnvelope(parsed)) {
          if (storageState.encrypted && storageState.deviceKey) {
            try {
              const value = await decryptData(parsed, storageState.deviceKey);
              storageState.cache.set(name, value);
            } catch (err) {
              console.warn(
                `[secureStorage] Could not decrypt "${name}"; discarding entry.`,
                err
              );
              try {
                storageState.ls.removeItem(fullKey);
              } catch {
                // Ignore
              }
            }
          } else {
            console.warn(
              `[secureStorage] Encrypted entry "${name}" unreadable in plain mode.`
            );
          }
          continue;
        }

        if (
          isJson &&
          parsed &&
          typeof parsed === 'object' &&
          parsed[PLAIN_MARKER] === true &&
          'data' in parsed
        ) {
          storageState.cache.set(name, parsed.data);
          if (storageState.encrypted) {
            keysToMigrate.push([name, parsed.data]);
          }
          continue;
        }

        // Legacy plaintext entry: keep in cache and migrate to encrypted if active
        storageState.cache.set(name, parsed);
        if (storageState.encrypted) {
          keysToMigrate.push([name, parsed]);
        }
      }
    }

    attachFlushListeners();
    storageState.initialized = true;

    for (const [name, value] of keysToMigrate) {
      storageState.pending.set(name, { type: 'set', value: cloneValue(value) });
    }
    if (keysToMigrate.length > 0) {
      await this.flush();
    }

    return { encrypted: storageState.encrypted, mode: storageState.mode };
  },

  /**
   * Synchronously read a key from the in-memory cache.
   * @param {string} key
   * @param {any} [defaultValue]
   * @returns {any}
   */
  get(key, defaultValue = undefined) {
    if (!storageState.cache.has(key)) return defaultValue;
    return cloneValue(storageState.cache.get(key));
  },

  /**
   * Update cache immediately and schedule debounced async encrypted persistence.
   * @param {string} key
   * @param {any} value
   */
  set(key, value) {
    const cloned = cloneValue(value);
    storageState.cache.set(key, cloned);
    storageState.pending.set(key, { type: 'set', value: cloned });
    if (storageState.ls) {
      scheduleFlush();
    }
  },

  /**
   * Remove a key from cache and schedule removal from backing storage.
   * @param {string} key
   */
  remove(key) {
    storageState.cache.delete(key);
    storageState.pending.set(key, { type: 'delete' });
    if (storageState.ls) {
      scheduleFlush();
    }
  },

  /**
   * Clear all namespaced keys from cache and backing storage.
   */
  clear() {
    if (storageState.debounceTimer !== null) {
      globalThis.clearTimeout(storageState.debounceTimer);
      storageState.debounceTimer = null;
    }
    storageState.cache.clear();
    storageState.pending.clear();

    if (storageState.ls) {
      const toDelete = [];
      for (let i = 0; i < storageState.ls.length; i += 1) {
        const k = storageState.ls.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) {
          toDelete.push(k);
        }
      }
      for (const k of toDelete) {
        try {
          storageState.ls.removeItem(k);
        } catch {
          // Ignore
        }
      }
    }
  },

  /**
   * Immediately flush all pending debounced writes without dropping updates.
   * @returns {Promise<void>}
   */
  flush() {
    if (storageState.debounceTimer !== null) {
      globalThis.clearTimeout(storageState.debounceTimer);
      storageState.debounceTimer = null;
    }
    if (storageState.pending.size === 0) {
      return storageState.flushChain;
    }

    const batch = Array.from(storageState.pending.entries());
    storageState.pending.clear();

    storageState.flushChain = storageState.flushChain.then(async () => {
      for (const [name, entry] of batch) {
        await persistEntry(name, entry);
      }
    });

    return storageState.flushChain;
  },

  /**
   * Returns true ONLY when values are actively encrypted with AES-GCM 256
   * and a non-extractable device key in IndexedDB.
   * @returns {boolean}
   */
  isEncrypted() {
    return storageState.encrypted;
  },

  /**
   * Current storage mode: 'encrypted' | 'plain' | 'memory-encrypted' | 'memory-plain' | 'uninitialized'.
   * @returns {string}
   */
  getMode() {
    return storageState.mode;
  },
};
