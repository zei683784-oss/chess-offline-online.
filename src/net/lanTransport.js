/**
 * Capacitor transport wrapper for the native Android `LocalLan` plugin.
 * Safe to import in regular web browsers / PWA (never crashes when non-native).
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import { DEFAULT_TCP_PORT, DEFAULT_UDP_PORT } from './protocol.js';

const LocalLan = registerPlugin('LocalLan');

/**
 * Returns true when running inside the native Android APK where `LocalLan` exists.
 * @returns {boolean}
 */
export function isLanSupported() {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('LocalLan');
}

export function createLanTransport() {
  const handles = [];

  async function clearListeners() {
    while (handles.length > 0) {
      const h = handles.pop();
      try {
        await h.remove();
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  return {
    isSupported: isLanSupported,

    async openHotspotSettings() {
      if (!isLanSupported()) return { opened: false, unsupported: true };
      return LocalLan.openHotspotSettings();
    },

    async getNetworkInfo() {
      if (!isLanSupported()) {
        return { localIp: '', gatewayIp: '192.168.43.1', isWifiOrHotspot: false, unsupported: true };
      }
      return LocalLan.getNetworkInfo();
    },

    async startHost({ port = DEFAULT_TCP_PORT, roomCode, hostName = 'Host' }) {
      if (!isLanSupported()) {
        throw new Error('LAN hosting requires the Android APK.');
      }
      return LocalLan.startHost({ port, roomCode, hostName });
    },

    async scanForHosts({ udpPort = DEFAULT_UDP_PORT, tcpPort = DEFAULT_TCP_PORT, timeoutMs = 6000 } = {}) {
      if (!isLanSupported()) {
        return { done: true, unsupported: true };
      }
      return LocalLan.scanForHosts({ udpPort, tcpPort, timeoutMs });
    },

    async connectToHost({ host, port = DEFAULT_TCP_PORT }) {
      if (!isLanSupported()) {
        throw new Error('LAN connection requires the Android APK.');
      }
      return LocalLan.connectToHost({ host, port });
    },

    async send(data) {
      if (!isLanSupported()) {
        throw new Error('LAN transport unavailable in web browser.');
      }
      return LocalLan.sendMessage({ data });
    },

    async onLanEvent(callback) {
      if (!isLanSupported()) return { remove: async () => {} };
      const handle = await LocalLan.addListener('lanEvent', callback);
      handles.push(handle);
      return handle;
    },

    async onHostFound(callback) {
      if (!isLanSupported()) return { remove: async () => {} };
      const handle = await LocalLan.addListener('hostFound', callback);
      handles.push(handle);
      return handle;
    },

    clearListeners,

    async stopAll() {
      await clearListeners();
      if (!isLanSupported()) return { ok: true };
      try {
        return await LocalLan.stopAll();
      } catch {
        return { ok: false };
      }
    },
  };
}
