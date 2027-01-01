/**
 * GameBackend.ts
 * ---------------
 * The "contract" every backend must follow. The screens only ever call
 * these methods, so we can swap the backend without touching any screen:
 *
 *   localBackend     -> keeps everything in this browser/phone (demo mode)
 *   supabaseBackend  -> real online game through Supabase
 *
 * Think of it like a Java interface with two implementations.
 */
import type { GameSettings, MyRole, Phase, Role, RoomState } from '../types';

export interface GameBackend {
  /** 'local' or 'supabase', shown as a small badge on the home screen. */
  readonly mode: 'local' | 'supabase';

  // ---------- Lobby ----------
  /** Host makes a new room. Returns the 4-letter code. */
  createRoom(settings: GameSettings): Promise<string>;
  /** Player joins with a code and a name. Returns their player id. */
  joinRoom(code: string, name: string): Promise<string>;
  /** LOCAL DEMO ONLY: fills the lobby with pretend players. */
  addDemoPlayers?(code: string, count: number): Promise<void>;
  /** Host removes someone who joined by mistake (lobby only). */
  removePlayer(code: string, playerId: string): Promise<void>;
  /** Host saves the Setup tab. */
  updateSettings(code: string, settings: GameSettings): Promise<void>;

  // ---------- Game (host only) ----------
  /** Deals roles, or reshuffles them. Allowed until the game starts; call it as often as you like. */
  dealRoles(code: string): Promise<void>;
  /** Host picks one player's role by hand (only after dealing, before the game starts). */
  setRole(code: string, playerId: string, role: Role): Promise<void>;
  /** Starts Night 1 with the dealt roles (deals first if the host skipped that).
   *  Refuses if the roles no longer make sense (no Mafia, or too many). */
  startGame(code: string): Promise<void>;
  /** Switch to night or day. Starting a night moves to the next round. */
  setPhase(code: string, phase: Phase): Promise<void>;
  /** Mark a player out (alive=false) or bring them back (alive=true, the undo). */
  setAlive(code: string, playerId: string, alive: boolean): Promise<void>;
  /** Start (seconds) or stop (null) the optional timer. */
  setTimer(code: string, seconds: number | null): Promise<void>;
  /** Host stops the game early. */
  endGame(code: string): Promise<void>;
  /** Same players, fresh game: back to the lobby, roles cleared. */
  backToLobby(code: string): Promise<void>;

  // ---------- Reading ----------
  /** Current room state, or null when the code doesn't exist. */
  getRoom(code: string): Promise<RoomState | null>;
  /** The role of the player on this device (null before the game starts).
   *  (Supabase finds "this device" from its secret, so it ignores playerId.) */
  getMyRole(code: string, playerId: string): Promise<MyRole | null>;
  /** Host only: every player's role, keyed by player id. */
  getAllRoles(code: string): Promise<Record<string, Role>>;
  /**
   * Calls `onChange` with the new state whenever anything in the room changes.
   * Returns a function that stops listening (call it when the screen closes).
   */
  subscribe(code: string, onChange: (room: RoomState | null) => void): () => void;
}
