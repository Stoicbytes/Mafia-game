/**
 * rules.ts
 * ---------
 * Pure game rules: no screens, no database. Just input -> output.
 * Because these are plain functions, they are easy to read and to test
 * (see scripts/check-rules.ts).
 *
 * The Supabase SQL (supabase/schema.sql) does the same things on the server.
 * If you change a rule here, change it there too.
 */
import type { GameSettings, Role, Team } from './types';

/** Letters and digits that can't be confused (no O/0, I/1, L). */
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Makes a 4-character room code such as "KQ7M". */
export function makeRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

/** A starting hint: about 1 Mafia for every 4 players (never less than 1). */
export function suggestedMafia(players: number): number {
  return Math.max(1, Math.floor(players / 4));
}

/** How many of each role a game with these settings will have. */
export function roleCounts(s: GameSettings, players: number) {
  const mafia = s.mafiaCount;
  const doctor = s.doctorOn ? s.doctorCount : 0;
  const police = s.policeOn ? s.policeCount : 0;
  const villager = players - mafia - doctor - police;
  return { mafia, doctor, police, villager };
}

/** "9 players: 2 Mafia, 1 Doctor, 1 Police, 5 Villagers" */
export function roleSummary(s: GameSettings, players: number): string {
  const c = roleCounts(s, players);
  const parts = [`${c.mafia} Mafia`];
  if (c.doctor) parts.push(`${c.doctor} Doctor`);
  if (c.police) parts.push(`${c.police} Police`);
  parts.push(`${Math.max(0, c.villager)} Villager${c.villager === 1 ? '' : 's'}`);
  return `${players} players: ${parts.join(', ')}`;
}

/**
 * Safety check before Start. Returns a list of problems (empty list = OK).
 * `joined` is how many players are really in the lobby.
 */
export function setupProblems(s: GameSettings, joined: number): string[] {
  const problems: string[] = [];
  const c = roleCounts(s, s.playersToday);
  if (s.playersToday < 4) problems.push('Mafia needs at least 4 players.');
  if (s.mafiaCount < 1) problems.push('There must be at least 1 Mafia.');
  if (c.villager < 0) problems.push('More special roles than players.');
  // Mafia must start as a minority, otherwise Mafia has already won.
  if (c.mafia >= s.playersToday - c.mafia) {
    problems.push('Too many Mafia: they would win straight away.');
  }
  if (joined < s.playersToday) {
    problems.push(`Waiting for ${s.playersToday - joined} more player(s) to join.`);
  }
  if (joined > s.playersToday) {
    problems.push(`${joined} joined but players today is ${s.playersToday}. Change the number or remove someone.`);
  }
  return problems;
}

/** Fisher-Yates shuffle: every order is equally likely. Returns a new array. */
export function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Deals roles: builds a "deck" of role cards, shuffles it,
 * and gives one card to each player id.
 */
export function dealRoles(playerIds: string[], s: GameSettings): Record<string, Role> {
  const c = roleCounts(s, playerIds.length);
  const deck: Role[] = [
    ...Array<Role>(c.mafia).fill('mafia'),
    ...Array<Role>(c.doctor).fill('doctor'),
    ...Array<Role>(c.police).fill('police'),
    ...Array<Role>(Math.max(0, c.villager)).fill('villager'),
  ];
  const shuffled = shuffle(deck);
  const result: Record<string, Role> = {};
  playerIds.forEach((id, i) => {
    result[id] = shuffled[i];
  });
  return result;
}

/**
 * Check before Start: after the host changes roles by hand, does the game still make sense?
 * Returns a problem message, or null when it's fine.
 */
export function dealtRolesProblem(roles: Role[]): string | null {
  const mafia = roles.filter((r) => r === 'mafia').length;
  if (mafia < 1) return 'There must be at least 1 Mafia. Change a role or reshuffle.';
  if (mafia >= roles.length - mafia) return 'Too many Mafia: they would win straight away. Change a role or reshuffle.';
  return null;
}

export function teamOf(role: Role): Team {
  return role === 'mafia' ? 'mafia' : 'village';
}

/**
 * Win check, run after every elimination.
 *  - Village wins when no Mafia is alive.
 *  - Mafia wins when living Mafia >= living villagers (Doctor and Police count as villagers).
 * Returns null while the game should go on.
 */
export function checkWinner(alive: { role: Role }[]): Team | null {
  const mafia = alive.filter((p) => p.role === 'mafia').length;
  const village = alive.length - mafia;
  if (mafia === 0) return 'village';
  if (mafia >= village) return 'mafia';
  return null;
}
