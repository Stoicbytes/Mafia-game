/**
 * localBackend.ts
 * ----------------
 * LOCAL DEMO MODE: the whole "database" is one JSON object kept in this
 * browser (localStorage) or, on a phone, in memory.
 *
 * Why it exists: so you can try the app today with no Supabase project.
 * On web, open the app in two or more tabs of the same browser: one tab is
 * the host, the others join as players, and they stay in sync because every
 * tab reads the same localStorage (the 'storage' event tells other tabs).
 *
 * The host can also add demo players and peek at any player's screen, so the
 * whole flow can be clicked through on one screen.
 */
import type { GameBackend } from './GameBackend';
import type { GameEvent, GameSettings, MyRole, Phase, Player, Role, RoomState } from '../types';
import { checkWinner, dealRoles, dealtRolesProblem, makeRoomCode } from '../rules';
import { deviceStorage, randomId } from '../identity';

/** What we save for each room: the public state plus the secret roles. */
interface StoredRoom extends Omit<RoomState, 'youAreHost' | 'youPlayerId'> {
  roles: Record<string, Role>;
}
interface Db {
  rooms: Record<string, StoredRoom>;
}

const DB_KEY = 'mafia.localdb.v1';
let memoryDb: Db = { rooms: {} };

function shared(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function load(): Db {
  const raw = shared()?.getItem(DB_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as Db;
    } catch {
      /* broken data: start fresh */
    }
  }
  return memoryDb;
}

// ---- listeners: screens that want to hear about changes ----
type Listener = () => void;
const listeners = new Set<Listener>();
const notify = () => listeners.forEach((l) => l());

// Another TAB changed the db -> tell our screens.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (e) => {
    if (e.key === DB_KEY) notify();
  });
}

function save(db: Db) {
  memoryDb = db;
  try {
    shared()?.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    /* blocked storage: the memory copy still works in this tab */
  }
  notify(); // this tab's screens
}

/** Load -> change -> save, in one step. Throws if the room doesn't exist. */
function update(code: string, change: (room: StoredRoom) => void) {
  const db = load();
  const room = db.rooms[code];
  if (!room) throw new Error('Room not found');
  change(room);
  save(db);
}

function addEvent(room: StoredRoom, message: string) {
  const ev: GameEvent = {
    id: randomId('e_'),
    round: room.round,
    phase: room.phase,
    message,
    createdAt: new Date().toISOString(),
  };
  room.events = [...room.events, ev];
}

/** Strip the secret roles before handing the room to a screen. */
function toPublic(room: StoredRoom, viewerId: string): RoomState {
  const { roles, ...pub } = room;
  const revealAll = room.status === 'ended';
  return {
    ...pub,
    dealCount: room.dealCount ?? 0,
    youAreHost: room.hostId === viewerId,
    youPlayerId: null, // demo mode remembers the player id per tab (see identity.ts)
    players: room.players.map((p) => ({
      ...p,
      revealedRole:
        revealAll || (!p.isAlive && room.settings.revealRoleOnOut) ? (roles[p.id] ?? null) : null,
    })),
  };
}

/** If roles were dealt but the game hasn't started, go back to the lobby. */
function undoDeal(room: StoredRoom) {
  if (room.status === 'dealt') {
    room.status = 'lobby';
    room.roles = {};
  }
}

const DEMO_NAMES = ['Arun', 'Priya', 'Karthik', 'Meena', 'Vijay', 'Sara', 'Ravi', 'Divya', 'Kavin', 'Nila', 'Surya', 'Anu'];

async function myId(): Promise<string> {
  let id = await deviceStorage.getItem('mafia.deviceId');
  if (!id) {
    id = randomId('d_');
    await deviceStorage.setItem('mafia.deviceId', id);
  }
  return id;
}

export const localBackend: GameBackend = {
  mode: 'local',

  async createRoom(settings: GameSettings) {
    const db = load();
    let code = makeRoomCode();
    while (db.rooms[code]) code = makeRoomCode();
    db.rooms[code] = {
      code,
      hostId: await myId(),
      status: 'lobby',
      phase: null,
      round: 0,
      settings,
      winner: null,
      timerEndsAt: null,
      dealCount: 0,
      players: [],
      events: [],
      roles: {},
    };
    save(db);
    return code;
  },

  async joinRoom(code, name) {
    const id = randomId('p_');
    update(code, (room) => {
      if (room.status === 'dealt') throw new Error('The host has already dealt the roles. Ask them to go back to the lobby.');
      if (room.status !== 'lobby') throw new Error('This game has already started.');
      const clean = name.trim().slice(0, 20);
      if (room.players.some((p) => p.name.toLowerCase() === clean.toLowerCase())) {
        throw new Error('Someone already has that name. Try another.');
      }
      room.players = [...room.players, { id, name: clean, isAlive: true, outIn: null }];
    });
    return id;
  },

  async addDemoPlayers(code, count) {
    update(code, (room) => {
      const used = new Set(room.players.map((p) => p.name));
      const free = DEMO_NAMES.filter((n) => !used.has(n));
      const added: Player[] = free.slice(0, count).map((name) => ({
        id: randomId('p_'),
        name,
        isAlive: true,
        outIn: null,
      }));
      room.players = [...room.players, ...added];
    });
  },

  async removePlayer(code, playerId) {
    update(code, (room) => {
      room.players = room.players.filter((p) => p.id !== playerId);
      undoDeal(room); // the dealt roles no longer fit the players
    });
  },

  async updateSettings(code, settings) {
    update(code, (room) => {
      room.settings = settings;
      undoDeal(room); // new role numbers: throw the old deal away
    });
  },

  async dealRoles(code) {
    update(code, (room) => {
      if (room.status !== 'lobby' && room.status !== 'dealt') throw new Error('The game has already started');
      room.roles = dealRoles(room.players.map((p) => p.id), room.settings);
      room.status = 'dealt';
      room.dealCount = (room.dealCount ?? 0) + 1;
    });
  },

  async setRole(code, playerId, role) {
    update(code, (room) => {
      if (room.status !== 'dealt') throw new Error('Deal the roles first, then change them before the game starts');
      room.roles[playerId] = role;
      room.dealCount = (room.dealCount ?? 0) + 1; // phones reload their card
    });
  },

  async startGame(code) {
    update(code, (room) => {
      if (room.status === 'lobby') {
        // Host skipped "Deal roles": deal now.
        room.roles = dealRoles(room.players.map((p) => p.id), room.settings);
        room.dealCount = (room.dealCount ?? 0) + 1;
      } else if (room.status !== 'dealt') {
        throw new Error('The game has already started');
      }
      const problem = dealtRolesProblem(room.players.map((p) => room.roles[p.id]));
      if (problem) throw new Error(problem);
      room.status = 'playing';
      room.winner = null;
      room.round = 1;
      room.phase = 'night';
      room.players = room.players.map((p) => ({ ...p, isAlive: true, outIn: null }));
      room.events = [];
      room.timerEndsAt = room.settings.timersOn
        ? new Date(Date.now() + room.settings.nightSeconds * 1000).toISOString()
        : null;
      addEvent(room, 'Game started. Night 1 falls.');
    });
  },

  async setPhase(code, phase: Phase) {
    update(code, (room) => {
      if (phase === 'night') room.round += 1;
      room.phase = phase;
      const secs = phase === 'night' ? room.settings.nightSeconds : room.settings.daySeconds;
      room.timerEndsAt = room.settings.timersOn ? new Date(Date.now() + secs * 1000).toISOString() : null;
      addEvent(room, phase === 'night' ? `Night ${room.round} falls.` : `Day ${room.round} begins.`);
    });
  },

  async setAlive(code, playerId, alive) {
    update(code, (room) => {
      const player = room.players.find((p) => p.id === playerId);
      if (!player || !room.phase) return;
      player.isAlive = alive;
      player.outIn = alive ? null : { round: room.round, phase: room.phase };
      addEvent(room, alive ? `${player.name} is back in (host undo).` : `${player.name} is out.`);

      // Win check after every change.
      const living = room.players.filter((p) => p.isAlive).map((p) => ({ role: room.roles[p.id] }));
      const winner = checkWinner(living);
      if (winner) {
        room.winner = winner;
        room.status = 'ended';
        room.timerEndsAt = null;
        addEvent(room, winner === 'mafia' ? 'The Mafia take over the village!' : 'The village caught every Mafia!');
      } else if (room.status === 'ended') {
        // An undo can bring the game back to life.
        room.status = 'playing';
        room.winner = null;
      }
    });
  },

  async setTimer(code, seconds) {
    update(code, (room) => {
      room.timerEndsAt = seconds ? new Date(Date.now() + seconds * 1000).toISOString() : null;
    });
  },

  async endGame(code) {
    update(code, (room) => {
      room.status = 'ended';
      room.timerEndsAt = null;
      addEvent(room, 'The host ended the game.');
    });
  },

  async backToLobby(code) {
    update(code, (room) => {
      room.status = 'lobby';
      room.phase = null;
      room.round = 0;
      room.winner = null;
      room.roles = {};
      room.events = [];
      room.timerEndsAt = null;
      room.players = room.players.map((p) => ({ ...p, isAlive: true, outIn: null }));
    });
  },

  async getRoom(code) {
    const room = load().rooms[code];
    return room ? toPublic(room, await myId()) : null;
  },

  async getMyRole(code, playerId): Promise<MyRole | null> {
    const room = load().rooms[code];
    const role = room?.roles[playerId];
    if (!room || !role) return null;
    const fellowMafia =
      role === 'mafia'
        ? room.players.filter((p) => p.id !== playerId && room.roles[p.id] === 'mafia').map((p) => p.name)
        : [];
    return { role, fellowMafia };
  },

  async getAllRoles(code) {
    return load().rooms[code]?.roles ?? {};
  },

  subscribe(code, onChange) {
    const listener = async () => {
      const room = load().rooms[code];
      onChange(room ? toPublic(room, await myId()) : null);
    };
    listeners.add(listener);
    listener(); // send the current state straight away
    return () => listeners.delete(listener);
  },
};
