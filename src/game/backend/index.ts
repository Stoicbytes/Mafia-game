/**
 * Picks the backend once, when the app starts:
 *  - Supabase keys in .env  -> online multiplayer (supabaseBackend)
 *  - no keys                -> local demo mode (localBackend)
 */
import type { GameBackend } from './GameBackend';
import { localBackend } from './localBackend';
import { supabaseBackend } from './supabaseBackend';

const hasSupabase = !!process.env.EXPO_PUBLIC_SUPABASE_URL && !!process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const backend: GameBackend = hasSupabase ? supabaseBackend : localBackend;
export type { GameBackend };
