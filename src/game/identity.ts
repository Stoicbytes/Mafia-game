/**
 * identity.ts
 * ------------
 * Small key-value storage that works on phone AND web.
 *
 * - On web we use sessionStorage, so every browser TAB is its own "device".
 *   That lets you test with several tabs (one host + some players), and a
 *   page refresh keeps you in your room.
 * - On a phone we use AsyncStorage (saved on the device).
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

function webSession(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null; // some sandboxed pages block storage
  }
}

const memory = new Map<string, string>();

export const deviceStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') return webSession()?.getItem(key) ?? memory.get(key) ?? null;
    return AsyncStorage.getItem(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      memory.set(key, value);
      try {
        webSession()?.setItem(key, value);
      } catch {
        /* storage full or blocked: memory copy is enough */
      }
      return;
    }
    await AsyncStorage.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    memory.delete(key);
    if (Platform.OS === 'web') {
      try {
        webSession()?.removeItem(key);
      } catch {}
      return;
    }
    await AsyncStorage.removeItem(key);
  },
};

/** Random id like "p_k3j9x2...". Good enough for a party game. */
export function randomId(prefix = ''): string {
  return prefix + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/** Remember which player this device is in a room, so reopening the app puts you back. */
export const myPlayerIn = {
  get: (code: string) => deviceStorage.getItem(`mafia.player.${code}`),
  set: (code: string, playerId: string) => deviceStorage.setItem(`mafia.player.${code}`, playerId),
  clear: (code: string) => deviceStorage.removeItem(`mafia.player.${code}`),
};

/**
 * ONLINE MODE identity: a long random secret made once per phone and kept
 * in the browser's localStorage (or AsyncStorage on a native phone), so the
 * same phone is recognised even after the browser is closed and reopened.
 *
 * The server never stores this secret, only a hash of it (see schema.sql).
 * Keep it private: whoever has it can act as this phone.
 */
let cachedSecret: string | null = null;

function newSecret(): string {
  const bytes = new Uint8Array(32);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes); // strong randomness (all browsers)
  } else {
    // Fallback for old native runtimes without Web Crypto.
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''); // 64 hex chars
}

export async function getDeviceSecret(): Promise<string> {
  if (cachedSecret) return cachedSecret;
  const KEY = 'mafia.deviceSecret';
  let secret: string | null = null;
  if (Platform.OS === 'web') {
    try {
      secret = window.localStorage.getItem(KEY);
      if (!secret) {
        secret = newSecret();
        window.localStorage.setItem(KEY, secret);
      }
    } catch {
      secret = secret ?? newSecret(); // storage blocked: works until the page is closed
    }
  } else {
    secret = await AsyncStorage.getItem(KEY);
    if (!secret) {
      secret = newSecret();
      await AsyncStorage.setItem(KEY, secret);
    }
  }
  cachedSecret = secret;
  return secret;
}
