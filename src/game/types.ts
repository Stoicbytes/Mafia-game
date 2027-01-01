/**
 * types.ts
 * ---------
 * The shapes of all game data. Both backends (local demo and Supabase)
 * return exactly these types, so the screens never care which one is used.
 */

/** Every role in version 1. "villager" is whoever is left over. */
export type Role = 'mafia' | 'doctor' | 'police' | 'villager';

/** Which team a role belongs to (used for the win check). */
export type Team = 'mafia' | 'village';

/**
 * lobby   = waiting for players
 * dealt   = roles handed out; the host can still reshuffle before starting
 * playing = game running
 * ended   = someone won (or the host stopped it)
 */
export type RoomStatus = 'lobby' | 'dealt' | 'playing' | 'ended';

/** The host switches between these two while the game is playing. */
export type Phase = 'night' | 'day';

/** Everything the host can change on the Setup tab. */
export interface GameSettings {
  /** How many people are playing today (the host types this each day). */
  playersToday: number;
  mafiaCount: number;
  doctorOn: boolean;
  doctorCount: number;
  policeOn: boolean;
  policeCount: number;
  /** When someone is out, show their role to everyone? */
  revealRoleOnOut: boolean;
  /**
   * How the day vote happens.
   *  - 'offline': the team argues and votes out loud, the host taps who is out (main way).
   *  - 'in-app':  players vote on their phones (planned for a later phase).
   */
  voteMode: 'offline' | 'in-app';
  /** Timers are OFF by default. The host can turn them on. */
  timersOn: boolean;
  nightSeconds: number;
  daySeconds: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  playersToday: 8,
  mafiaCount: 2,
  doctorOn: true,
  doctorCount: 1,
  policeOn: true,
  policeCount: 1,
  revealRoleOnOut: true,
  voteMode: 'offline',
  timersOn: false,
  nightSeconds: 60,
  daySeconds: 180,
};

/** A player as everyone in the room sees them (no role here on purpose!). */
export interface Player {
  id: string;
  name: string;
  isAlive: boolean;
  /** Filled in when the player goes out, e.g. { round: 2, phase: 'night' }. */
  outIn?: { round: number; phase: Phase } | null;
  /** Only set when the rules allow everyone to see it (out + reveal on, or game over). */
  revealedRole?: Role | null;
}

/** One line in the story log, e.g. "Night 2: Arun is out". */
export interface GameEvent {
  id: string;
  round: number;
  phase: Phase | null;
  message: string;
  createdAt: string;
}

/** The public state of one room. Every screen renders from this. */
export interface RoomState {
  code: string;
  hostId: string;
  status: RoomStatus;
  phase: Phase | null;
  /** Round 1 starts with the first night. */
  round: number;
  settings: GameSettings;
  winner: Team | null;
  /** ISO time when the optional timer runs out, or null when no timer is running. */
  timerEndsAt: string | null;
  /** Goes up by 1 on every deal/reshuffle, so phones know to reload their role card. */
  dealCount: number;
  players: Player[];
  events: GameEvent[];
  /** True when the phone looking at this room is the host's phone. */
  youAreHost: boolean;
  /** The player id of the phone looking at this room (null for the host or if unknown). */
  youPlayerId: string | null;
}

/** What a single player is allowed to know about their own role. */
export interface MyRole {
  role: Role;
  /** Names of the other Mafia (only filled in for Mafia players). */
  fellowMafia: string[];
}
