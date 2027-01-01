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
