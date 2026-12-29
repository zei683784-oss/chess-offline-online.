import assert from 'node:assert/strict';
import {
  CryptoError,
  isCryptoAvailable,
  encryptData,
  decryptData,
  hashString,
  generateSessionKey,
  exportKey,
  importKey,
} from '../src/security/crypto.js';

async function runTests() {
  assert.equal(isCryptoAvailable(), true, 'Web Crypto must be available in Node 20+');

  // 1. SHA-256 known answer test
  const sha = await hashString('abc');
  assert.equal(
    sha,
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    'SHA-256 of "abc" must match standard test vector'
  );
  console.log('✓ SHA-256("abc") matches known vector');

  // 2. Roundtrip with passphrase: string, object, and Arabic text
  const passphrase = 'test-passphrase-chess-2026';
  const payloads = [
    'Hello Royal Chess',
    { mode: 'ai', level: 'master', side: 'white', score: 42, moves: ['e4', 'e5', 'Nf3'] },
    'تم التطوير بواسطة زين علي — الشطرنج الملكي ♔',
    { title: 'الشطرنج الملكي', notes: ['نقلة أولى', 'كش ملك'] },
  ];

  for (const payload of payloads) {
    const encrypted = await encryptData(payload, passphrase);
    assert.equal(encrypted.v, 1);
    assert.equal(encrypted.alg, 'AES-GCM-256');
    assert.equal(typeof encrypted.iv, 'string');
    assert.equal(typeof encrypted.ct, 'string');
    assert.equal(typeof encrypted.salt, 'string');

    const decrypted = await decryptData(encrypted, passphrase);
    assert.deepEqual(decrypted, payload, 'Roundtrip payload mismatch');
  }
  console.log('✓ Passphrase roundtrip passed for strings, objects, and Arabic text');

  // 3. Two encryptions of the same payload must differ (fresh IV & salt)
  const encA = await encryptData('identical payload', passphrase);
  const encB = await encryptData('identical payload', passphrase);
  assert.notEqual(encA.iv, encB.iv, 'IVs must be unique per encryption');
  assert.notEqual(encA.ct, encB.ct, 'Ciphertexts must differ per encryption');
  assert.notEqual(encA.salt, encB.salt, 'Salts must differ per passphrase encryption');
  console.log('✓ Repeated encryptions produce distinct IVs, salts, and ciphertexts');

  // 4. Wrong passphrase throws CryptoError
  await assert.rejects(
    () => decryptData(encA, 'wrong-passphrase'),
    (err) => err instanceof CryptoError,
    'Wrong passphrase must throw CryptoError'
  );
  console.log('✓ Wrong passphrase throws CryptoError');

  // 5. Tampered ciphertext throws CryptoError
  const ctBytes = Buffer.from(encA.ct, 'base64');
  ctBytes[0] ^= 0xff;
  const tampered = { ...encA, ct: ctBytes.toString('base64') };
  await assert.rejects(
    () => decryptData(tampered, passphrase),
    (err) => err instanceof CryptoError,
    'Tampered ciphertext must throw CryptoError'
  );
  console.log('✓ Tampered ciphertext throws CryptoError');

  // 6. Malformed envelope throws CryptoError
  await assert.rejects(
    () => decryptData({ v: 99, alg: 'AES-GCM-256', iv: encA.iv, ct: encA.ct }, passphrase),
    (err) => err instanceof CryptoError,
    'Malformed version must throw CryptoError'
  );
  console.log('✓ Malformed cipher envelope throws CryptoError');

  // 7. Session key generation, export, import, and CryptoKey roundtrip
  const sessionKey = await generateSessionKey();
  const exported = await exportKey(sessionKey);
  const reimported = await importKey(exported);
  const keyEnv = await encryptData({ room: 'AB12', msg: 'سلام' }, sessionKey);
  assert.equal(keyEnv.salt, undefined, 'Direct CryptoKey envelope should omit salt');
  const keyDec = await decryptData(keyEnv, reimported);
  assert.deepEqual(keyDec, { room: 'AB12', msg: 'سلام' });
  console.log('✓ Session key export/import and CryptoKey roundtrip passed');

  console.log('All crypto tests passed.');
}

runTests().catch((err) => {
  console.error('Crypto tests failed:', err);
  process.exit(1);
});
