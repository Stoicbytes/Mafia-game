/**
 * supabaseBackend.ts
 * -------------------
 * ONLINE MODE: the real multiplayer game through Supabase.
 * Used automatically when EXPO_PUBLIC_SUPABASE_URL and
 * EXPO_PUBLIC_SUPABASE_ANON_KEY are set (see .env.example and README).
 *
 * How it works (no sign-in at all):
 *  - Each phone has a long random secret (identity.ts -> getDeviceSecret).
 *  - Every read and write is a SQL function call (supabase.rpc) that gets the
 *    secret as p_secret. The database checks it, so a phone only ever sees
 *    what it is allowed to see (its own role, or all roles for the host).
 *  - Live updates: every 2 seconds we ask get_room again ("polling"), and
 *    right after this phone changes something we ask immediately.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { GameBackend } from './GameBackend';
import type { GameEvent, GameSettings, MyRole, Player, Role, RoomState } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { getDeviceSecret } from '../identity';

const POLL_MS = 2000;

let client: SupabaseClient | null = null;
function db(): SupabaseClient {
  if (!client) {
    client = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!, {
      // We never sign in, so switch off everything to do with sessions.
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return client;
}

/** Call a SQL function with this phone's secret added, and turn errors into normal JS errors. */
async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(fn, { p_secret: await getDeviceSecret(), ...args });
  if (error) throw new Error(error.message);
  return data as T;
}

/** The JSON that get_room returns (snake_case, straight from SQL). */
interface RoomJson {
  code: string;
  status: RoomState['status'];
  phase: RoomState['phase'];
  round: number;
  settings: GameSettings;
  winner: RoomState['winner'];
  timer_ends_at: string | null;
  deal_count: number;
  you_are_host: boolean;
  you_player_id: string | null;
  players: { id: string; name: string; is_alive: boolean; out_round: number | null; out_phase: 'night' | 'day' | null; revealed_role: Role | null }[];
  events: { id: number; round: number; phase: 'night' | 'day' | null; message: string; created_at: string }[];
}

/** Turn the SQL JSON into the RoomState shape every screen uses. */
function toRoomState(r: RoomJson): RoomState {
  return {
    code: r.code,
    hostId: '', // not needed online: youAreHost says it
    status: r.status,
    phase: r.phase,
    round: r.round,
    settings: { ...DEFAULT_SETTINGS, ...r.settings },
    winner: r.winner,
    timerEndsAt: r.timer_ends_at,
    dealCount: r.deal_count ?? 0,
    youAreHost: r.you_are_host,
    youPlayerId: r.you_player_id,
    players: r.players.map(
      (p): Player => ({
        id: p.id,
        name: p.name,
        isAlive: p.is_alive,
        outIn: p.out_round && p.out_phase ? { round: p.out_round, phase: p.out_phase } : null,
        revealedRole: p.revealed_role,
      }),
    ),
    events: r.events.map(
      (e): GameEvent => ({ id: String(e.id), round: e.round, phase: e.phase, message: e.message, createdAt: e.created_at }),
    ),
  };
}

async function loadRoom(code: string): Promise<RoomState | null> {
  const json = await rpc<RoomJson | null>('get_room', { p_code: code });
  return json ? toRoomState(json) : null;
}

// ---- "ask again now" after this phone changes something ----
const pokers = new Map<string, Set<() => void>>();
function pokeRoom(code: string) {
  pokers.get(code.toUpperCase())?.forEach((f) => f());
}
/** Run a write, then refresh the room straight away. */
async function write(code: string, fn: string, args: Record<string, unknown> = {}) {
  await rpc(fn, { p_code: code, ...args });
  pokeRoom(code);
}

export const supabaseBackend: GameBackend = {
  mode: 'supabase',

  createRoom: (settings) => rpc<string>('create_room', { p_settings: settings }),
  joinRoom: (code, name) => rpc<string>('join_room', { p_code: code, p_name: name }),
  removePlayer: (code, playerId) => write(code, 'remove_player', { p_player: playerId }),
  updateSettings: (code, settings) => write(code, 'update_settings', { p_settings: settings }),
  dealRoles: (code) => write(code, 'deal_roles'),
  setRole: (code, playerId, role) => write(code, 'set_role', { p_player: playerId, p_role: role }),
  startGame: (code) => write(code, 'start_game'),
  setPhase: (code, phase) => write(code, 'set_phase', { p_phase: phase }),
  setAlive: (code, playerId, alive) => write(code, 'set_alive', { p_player: playerId, p_alive: alive }),
  setTimer: (code, seconds) => write(code, 'set_timer', { p_seconds: seconds }),
  endGame: (code) => write(code, 'end_game'),
  backToLobby: (code) => write(code, 'back_to_lobby'),

  getRoom: loadRoom,

  async getMyRole(code): Promise<MyRole | null> {
    const rows = await rpc<{ role: Role; fellow_mafia: string[] }[]>('my_role', { p_code: code });
    return rows?.[0] ? { role: rows[0].role, fellowMafia: rows[0].fellow_mafia ?? [] } : null;
  },

  async getAllRoles(code) {
    const rows = await rpc<{ player_id: string; role: Role }[]>('host_roles', { p_code: code });
    const result: Record<string, Role> = {};
    (rows ?? []).forEach((r) => (result[r.player_id] = r.role));
    return result;
  },

  subscribe(code, onChange) {
    let stopped = false;
    let last = ''; // only re-render when something really changed
    let busy = false;
    let again = false; // a poke arrived while we were already asking

    const check = async (): Promise<void> => {
      if (stopped) return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        const room = await loadRoom(code);
        const key = JSON.stringify(room);
        if (!stopped && key !== last) {
          last = key;
          onChange(room);
        }
      } catch {
        /* network hiccup: try again on the next tick */
      } finally {
        busy = false;
      }
      if (again) {
        again = false;
        return check();
      }
    };

    const key = code.toUpperCase();
    if (!pokers.has(key)) pokers.set(key, new Set());
    pokers.get(key)!.add(check);

    check(); // right away
    const timer = setInterval(check, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
      pokers.get(key)?.delete(check);
    };
  },
};
