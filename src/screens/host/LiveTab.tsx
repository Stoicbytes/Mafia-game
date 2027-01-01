/**
 * Host dashboard, Live tab: the game in progress.
 *  - Night/Day banner and the one big "next phase" button
 *  - "Say next" narration lines
 *  - Player cards: tap one, then "Mark out" (or "Bring back" to undo)
 *  - Story log and host controls
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { backend } from '../../game/backend';
import { useAllRoles, useCountdown } from '../../game/useRoom';
import type { Player, Role, RoomState } from '../../game/types';
import { Avatar, Body, CartoonButton, Card, Chip, ErrorText, PhaseBanner, TimerText, Title } from '../../ui/components';
import { PoofArt, RoleArt } from '../../ui/RoleArt';
import { colors, ROLE_INFO } from '../../ui/theme';
import { narrationFor } from './narration';

export function LiveTab({ room }: { room: RoomState }) {
  const roles = useAllRoles(room.code, room);
  const secondsLeft = useCountdown(room.timerEndsAt);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wide = useWindowDimensions().width >= 900;

  const run = (fn: () => Promise<unknown>) => fn().then(() => setError(null)).catch((e: Error) => setError(e.message));
  const alive = room.players.filter((p) => p.isAlive);
  const mafiaLeft = alive.filter((p) => roles[p.id] === 'mafia').length;
  const isNight = room.phase !== 'day';
  const ended = room.status === 'ended';

  const nextPhase = () => {
    setSelected(null);
    run(() => backend.setPhase(room.code, isNight ? 'day' : 'night'));
  };
  const toggleOut = (p: Player) => {
    setSelected(null);
    run(() => backend.setAlive(room.code, p.id, !p.isAlive));
  };

  const players = (
    <Card style={{ gap: 12 }}>
      <View style={styles.headRow}>
        <Title size={22}>Players</Title>
        <Body color={colors.muted} size={14}>
          {alive.length} alive · {room.players.length - alive.length} out · {mafiaLeft} Mafia left
        </Body>
      </View>
      <View style={styles.grid}>
        {room.players.map((p) => (
          <PlayerCard
            key={p.id}
            player={p}
            role={roles[p.id]}
            selected={selected === p.id}
            disabled={ended}
            onPress={() => setSelected(selected === p.id ? null : p.id)}
            onToggleOut={() => toggleOut(p)}
            isNight={isNight}
          />
        ))}
      </View>
      {!ended && <Body color={colors.muted} size={13}>Tap a player to mark them out. Made a mistake? Tap again and bring them back.</Body>}
    </Card>
  );

  const side = (
    <View style={{ gap: 16, flex: wide ? 1 : undefined }}>
      {!ended && (
        <Card color={colors.ink} style={{ gap: 8, borderColor: colors.yellow }}>
          <Body color={colors.yellow} size={13}>SAY NEXT</Body>
          {narrationFor(room.phase, room.settings).map((line, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
              <Body color={colors.yellow}>{i + 1}.</Body>
              <Body style={{ flex: 1 }} size={15}>{line}</Body>
            </View>
          ))}
        </Card>
      )}

      <Card style={{ gap: 10 }}>
        <Title size={20}>Host controls</Title>
        {room.settings.timersOn && !ended && (
          <View style={styles.inline}>
            <CartoonButton small kind="plain" label="Restart timer" onPress={() => run(() => backend.setTimer(room.code, isNight ? room.settings.nightSeconds : room.settings.daySeconds))} />
            <CartoonButton small kind="plain" label="Stop timer" onPress={() => run(() => backend.setTimer(room.code, null))} />
          </View>
        )}
        <CartoonButton small kind="plain" label="New game, same players" onPress={() => run(() => backend.backToLobby(room.code))} />
        {!ended &&
          (confirmEnd ? (
            <View style={styles.inline}>
              <CartoonButton small kind="danger" label="Yes, end it" onPress={() => run(() => backend.endGame(room.code))} />
              <CartoonButton small kind="plain" label="Keep playing" onPress={() => setConfirmEnd(false)} />
            </View>
          ) : (
            <CartoonButton small kind="danger" label="End game" onPress={() => setConfirmEnd(true)} />
          ))}
      </Card>

      <Card style={{ gap: 6 }}>
        <Title size={20}>Story so far</Title>
        {[...room.events].reverse().map((e) => (
          <Body key={e.id} size={14} color={colors.muted}>
            <Body size={14} color={colors.text}>{e.phase === 'day' ? `Day ${e.round}` : `Night ${e.round}`}: </Body>
            {e.message}
          </Body>
        ))}
      </Card>

      {backend.mode === 'local' && (
        <Card color={colors.panelLight} style={{ gap: 8 }}>
          <Title size={18}>Demo: peek at a phone</Title>
          <Body size={13} color={colors.muted}>Local demo only. See what a player's screen shows right now.</Body>
          <View style={styles.inline}>
            {room.players.map((p) => (
              <CartoonButton key={p.id} small kind="plain" label={p.name} onPress={() => router.push(`/play/${room.code}?as=${p.id}`)} />
            ))}
          </View>
        </Card>
      )}
    </View>
  );

  return (
    <View style={{ gap: 16 }}>
      {ended ? (
        <GameOver room={room} roles={roles} onAgain={() => run(() => backend.backToLobby(room.code))} />
      ) : (
        <PhaseBanner
          phase={room.phase}
          round={room.round}
          right={
            <View style={{ alignItems: 'flex-end', gap: 8 }}>
              {room.settings.timersOn && <TimerText seconds={secondsLeft} color={isNight ? colors.yellow : colors.ink} />}
              <CartoonButton small label={isNight ? 'Start day' : 'Start night'} kind={isNight ? 'primary' : 'night'} onPress={nextPhase} />
            </View>
          }
        />
      )}
      <ErrorText message={error} />
      {wide ? (
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
          <View style={{ flex: 2 }}>{players}</View>
          {side}
        </View>
      ) : (
        <>
          {players}
          {side}
        </>
      )}
    </View>
  );
}

function PlayerCard({
  player,
  role,
  selected,
  disabled,
  isNight,
  onPress,
  onToggleOut,
}: {
  player: Player;
  role?: Role;
  selected: boolean;
  disabled: boolean;
  isNight: boolean;
  onPress: () => void;
  onToggleOut: () => void;
}) {
  const info = role ? ROLE_INFO[role] : null;
  const out = !player.isAlive;
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.playerCard, out && styles.outCard, selected && { borderColor: colors.yellow }]}>
      <View style={styles.inline}>
        <Avatar name={player.name} faded={out} />
        <View style={{ flex: 1 }}>
          <Body numberOfLines={1} style={out && { textDecorationLine: 'line-through', color: colors.muted }}>{player.name}</Body>
          <Body size={12} color={out ? colors.red : colors.green}>
            {out ? `Out (${player.outIn?.phase === 'day' ? 'Day' : 'Night'} ${player.outIn?.round ?? ''})` : 'Alive'}
          </Body>
        </View>
      </View>
      {/* Only the host sees this row: the player's secret role. */}
      <View style={styles.inline}>
        {out ? <PoofArt size={36} /> : role ? <RoleArt role={role} size={36} /> : null}
        {info && <Chip label={info.name} color={out ? colors.out : info.color} textColor={colors.ink} />}
      </View>
      {selected && (
        <CartoonButton
          small
          kind={out ? 'plain' : 'danger'}
          label={out ? 'Bring back' : isNight ? 'Mark out' : 'Voted out'}
          onPress={onToggleOut}
        />
      )}
    </Pressable>
  );
}

function GameOver({ room, roles, onAgain }: { room: RoomState; roles: Record<string, Role>; onAgain: () => void }) {
  const mafiaWon = room.winner === 'mafia';
  return (
    <Card color={room.winner ? (mafiaWon ? colors.red : colors.green) : colors.panelLight} style={{ gap: 10, alignItems: 'center' }}>
      <RoleArt role={mafiaWon ? 'mafia' : 'villager'} size={110} />
      <Title size={40} color="#fff" style={{ textAlign: 'center' }}>
        {room.winner ? (mafiaWon ? 'MAFIA WINS!' : 'VILLAGE WINS!') : 'GAME ENDED'}
      </Title>
      <View style={[styles.inline, { justifyContent: 'center' }]}>
        {room.players.map((p) => (
          <Chip key={p.id} label={`${p.name}: ${roles[p.id] ? ROLE_INFO[roles[p.id]].name : '?'}`} color={colors.ink} />
        ))}
      </View>
      <CartoonButton label="Play again, same players" onPress={onAgain} />
    </Card>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  playerCard: {
    flexGrow: 1,
    flexBasis: 140, // two cards per row even on a phone
    maxWidth: 280,
    gap: 8,
    padding: 12,
    backgroundColor: colors.panelLight,
    borderWidth: 3,
    borderColor: colors.ink,
    borderRadius: 20,
    boxShadow: `4px 4px 0px ${colors.ink}`,
  },
  outCard: { backgroundColor: '#25273F', opacity: 0.85, transform: [{ rotate: '-1.5deg' }] },
});
