/**
 * Quick checks for the pure game rules. Run with:  npm run test:rules
 * (Node 22+ can run TypeScript directly with --experimental-strip-types.)
 */
import assert from 'node:assert/strict';
import { checkWinner, dealRoles, dealtRolesProblem, makeRoomCode, roleSummary, setupProblems } from '../src/game/rules.ts';
import { DEFAULT_SETTINGS } from '../src/game/types.ts';

const s = { ...DEFAULT_SETTINGS, playersToday: 9, mafiaCount: 2 };

// Room codes: 4 characters, no look-alikes.
for (let i = 0; i < 200; i++) assert.match(makeRoomCode(), /^[A-HJKMNP-Z2-9]{4}$/);

// Dealing: right number of each role, every player gets exactly one.
const ids = Array.from({ length: 9 }, (_, i) => `p${i}`);
const roles = Object.values(dealRoles(ids, s));
assert.equal(roles.length, 9);
assert.equal(roles.filter((r) => r === 'mafia').length, 2);
assert.equal(roles.filter((r) => r === 'doctor').length, 1);
assert.equal(roles.filter((r) => r === 'police').length, 1);
assert.equal(roles.filter((r) => r === 'villager').length, 5);
assert.equal(roleSummary(s, 9), '9 players: 2 Mafia, 1 Doctor, 1 Police, 5 Villagers');

// Setup safety checks.
assert.deepEqual(setupProblems(s, 9), []);
assert.ok(setupProblems(s, 7).some((p) => p.includes('Waiting for 2')));
assert.ok(setupProblems({ ...s, mafiaCount: 5 }, 9).some((p) => p.includes('Too many Mafia')));
assert.ok(setupProblems({ ...s, playersToday: 3 }, 3).length > 0);

// Win check.
assert.equal(checkWinner([{ role: 'villager' }, { role: 'doctor' }]), 'village');
assert.equal(checkWinner([{ role: 'mafia' }, { role: 'villager' }]), 'mafia');
assert.equal(checkWinner([{ role: 'mafia' }, { role: 'villager' }, { role: 'police' }]), null);

// After the host changes roles by hand.
assert.equal(dealtRolesProblem(['mafia', 'villager', 'doctor', 'police']), null);
assert.match(dealtRolesProblem(['villager', 'villager', 'doctor', 'police']) ?? '', /at least 1 Mafia/);
assert.match(dealtRolesProblem(['mafia', 'mafia', 'villager', 'police']) ?? '', /Too many Mafia/);

console.log('All rule checks passed ✔');
