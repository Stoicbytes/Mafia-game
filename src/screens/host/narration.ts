/**
 * What the host should SAY in each phase. Shown in the "Say next" box.
 * Only lines for roles that are switched on are shown.
 */
import type { GameSettings, Phase } from '../../game/types';

export function narrationFor(phase: Phase | null, s: GameSettings): string[] {
  if (phase === 'day') {
    return [
      '"Everyone, wake up!" Say who the Mafia knocked out, or that the Doctor saved them.',
      'Tap that player and mark them out (skip if they were saved).',
      'Let the village shout, argue and convince. This part is the fun!',
      'When the village decides, tap the chosen player and mark them out. No decision? Nobody goes out.',
      'Then tap Start night.',
    ];
  }
  const lines = ['"Everyone, close your eyes."', '"Mafia, open your eyes. Silently agree on one person." Remember who. "Mafia, close your eyes."'];
  if (s.doctorOn) lines.push('"Doctor, open your eyes. Point at one person to save." Remember who. "Doctor, close your eyes."');
  if (s.policeOn) lines.push('"Police, open your eyes. Point at one person." Thumbs up if they are Mafia, thumbs down if not. "Police, close your eyes."');
  lines.push("Tap Start day. Don't mark anyone out yet, or the phones will give it away.");
  return lines;
}
