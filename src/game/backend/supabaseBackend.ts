/**
 * supabaseBackend.ts
 * -------------------
 * ONLINE MODE: the real multiplayer game through Supabase.
 * Used automatically when EXPO_PUBLIC_SUPABASE_URL and
 * EXPO_PUBLIC_SUPABASE_ANON_KEY are set (see .env.example and README).
 *
 * How it works:
 *  - Each device signs in anonymously (no sign-up), which gives it a user id.
 *  - Reads go straight to the tables; RLS rules decide which rows we get.
 *  - Writes call the SQL functions in supabase/schema.sql (supabase.rpc).
 *  - Realtime tells us when rooms/players/events change; we then reload the room.
 */
import { Platform } from 'react-native';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { GameBackend } from './GameBackend';
import type { GameEvent, GameSettings, MyRole, Player, Role, RoomState } from '../types';
import { DEFAULT_SETTINGS } from '../types';

// On web use sessionStorage so each tab is a separate "device" (handy for testing).
const webStorage = {
  getItem: (k: string) => (typeof window !== 'undefined' ? window.sessionStorage.getItem(k) : null),
  setItem: (k: string, v: string) => window.sessionStorage.setItem(k, v),
  removeItem: (k: string) => window.sessionStorage.removeItem(k),
};

let client: SupabaseClient | null = null;
function db(): SupabaseClient {
  if (!client) {
    client = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: {
        storage: Platform.OS === 'web' ? webStorage : AsyncStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

/**
 * Make sure this device is signed in (anonymously) and return its user id.
 * Several screens may ask at the same moment on first open, so we share one
 * sign-in promise; otherwise one phone could accidentally create two users.
 */
let signingIn: Promise<string> | null = null;
async function ensureUser(): Promise<string> {
  const { data } = await db().auth.getSession();
  if (data.session) return data.session.user.id;
  if (!signingIn) {
    signingIn = db()
      .auth.signInAnonymously()
      .then(({ data: signed, error }) => {
        if (error || !signed.user) throw new Error(error?.message ?? 'Could not sign in');
        return signed.user.id;
      })
      .finally(() => {
        signingIn = null;
      });
  }
  return signingIn;
}

/** Call a SQL function and turn a database error into a normal JS error. */
async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  await ensureUser();
  const { data, error } = await db().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** Load a room and turn database rows (snake_case) into our RoomState (camelCase). */
async function loadRoom(code: string): Promise<RoomState | null> {
  await ensureUser();
  const { data: room } = await db().from('rooms').select('*').eq('code', code.toUpperCase()).maybeSingle();
  if (!room) return null;

  const [{ data: players }, { data: events }, { data: revealed }] = await Promise.all([
    db().from('players').select('*').eq('room_id', room.id).order('joined_at'),
    db().from('events').select('*').eq('room_id', room.id).order('id'),
    db().rpc('revealed_roles', { p_code: room.code }),
  ]);
  const revealedMap = new Map<string, Role>(
    ((revealed ?? []) as { player_id: string; role: Role }[]).map((r) => [r.player_id, r.role]),
  );

  return {
    code: room.code,
    hostId: room.host_user_id,
    status: room.status,
    phase: room.phase,
    round: room.round,
    settings: { ...DEFAULT_SETTINGS, ...(room.settings as GameSettings) },
    winner: room.winner,
    timerEndsAt: room.timer_ends_at,
    players: (players ?? []).map(
      (p): Player => ({
        id: p.id,
        name: p.name,
        isAlive: p.is_alive,
        outIn: p.out_round ? { round: p.out_round, phase: p.out_phase } : null,
        revealedRole: revealedMap.get(p.id) ?? null,
      }),
    ),
    events: (events ?? []).map(
      (e): GameEvent => ({
        id: String(e.id),
        round: e.round,
        phase: e.phase,
        message: e.message,
        createdAt: e.created_at,
      }),
    ),
  };
}

export const supabaseBackend: GameBackend = {
  mode: 'supabase',
  getMyId: ensureUser,

  createRoom: (settings) => rpc<string>('create_room', { p_settings: settings }),
  joinRoom: (code, name) => rpc<string>('join_room', { p_code: code, p_name: name }),
  removePlayer: (code, playerId) => rpc('remove_player', { p_code: code, p_player: playerId }).then(() => {}),
  updateSettings: (code, settings) => rpc('update_settings', { p_code: code, p_settings: settings }).then(() => {}),
  startGame: (code) => rpc('start_game', { p_code: code }).then(() => {}),
  setPhase: (code, phase) => rpc('set_phase', { p_code: code, p_phase: phase }).then(() => {}),
  setAlive: (code, playerId, alive) =>
    rpc('set_alive', { p_code: code, p_player: playerId, p_alive: alive }).then(() => {}),
  setTimer: (code, seconds) => rpc('set_timer', { p_code: code, p_seconds: seconds }).then(() => {}),
  endGame: (code) => rpc('end_game', { p_code: code }).then(() => {}),
  backToLobby: (code) => rpc('back_to_lobby', { p_code: code }).then(() => {}),

  getRoom: loadRoom,

  async getMyRole(code): Promise<MyRole | null> {
    const rows = await rpc<{ role: Role; fellow_mafia: string[] }[]>('my_role', { p_code: code });
    return rows?.[0] ? { role: rows[0].role, fellowMafia: rows[0].fellow_mafia ?? [] } : null;
  },

  async getAllRoles(code) {
    // RLS only returns every row to the host; players get just their own.
    const room = await loadRoom(code);
    if (!room) return {};
    const { data: rows } = await db()
      .from('roles')
      .select('player_id, role, rooms!inner(code)')
      .eq('rooms.code', room.code);
    const result: Record<string, Role> = {};
    (rows ?? []).forEach((r: { player_id: string; role: Role }) => (result[r.player_id] = r.role));
    return result;
  },

  subscribe(code, onChange) {
    let stopped = false;
    const reload = () => loadRoom(code).then((r) => !stopped && onChange(r)).catch(() => {});
    reload();

    // One channel per room; any change to these tables -> reload the whole room.
    // (Simple and easy to follow. Fine for a party of ~15 people.)
    const channel = db().channel(`room-${code}`);
    for (const table of ['rooms', 'players', 'events']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, reload);
    }
    channel.subscribe();

    return () => {
      stopped = true;
      db().removeChannel(channel);
    };
  },
};
