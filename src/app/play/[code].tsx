/**
 * Player's phone (/play/KQ7M).
 * Shows ONE thing at a time:
 *   lobby   -> "You're in, waiting for the host"
 *   playing -> Night/Day banner, your secret role card, who is still alive
 *   out     -> "You are out" (you can still watch)
 *   ended   -> who won and everyone's role
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { backend } from '../../game/backend';
import { myPlayerIn } from '../../game/identity';
import { useCountdown, useMyRole, useRoom } from '../../game/useRoom';
import type { RoomState } from '../../game/types';
import { Avatar, Body, CartoonButton, Card, Chip, PhaseBanner, Screen, TimerText, Title } from '../../ui/components';
import { RoleCard } from '../../ui/RoleCard';
import { MoonArt, PoofArt, RoleArt } from '../../ui/RoleArt';
import { colors, ROLE_INFO } from '../../ui/theme';

export default function PlayerScreen() {
  // `as` is only used by the local demo's "peek at a phone" buttons.
  const { code, as } = useLocalSearchParams<{ code: string; as?: string }>();
  const peeking = backend.mode === 'local' && !!as;
  const [storedId, setStoredId] = useState<string | null | undefined>(undefined);
  const { room, loading } = useRoom(code);
  // Who am I? Demo peek -> that player. Online -> the server tells us (room.youPlayerId).
  // Otherwise -> the player id this device saved when it joined.
  const playerId = peeking ? as! : (room?.youPlayerId ?? storedId ?? null);
  const myRole = useMyRole(code, playerId, room);
  const secondsLeft = useCountdown(room?.timerEndsAt ?? null);

  useEffect(() => {
    myPlayerIn.get(code).then((id) => setStoredId(id));
  }, [code]);

  // Not joined on this device -> go to the join screen with the code filled in.
  const notJoined = !loading && storedId !== undefined && !playerId;
  useEffect(() => {
    if (notJoined) router.replace(`/join/${code}`);
  }, [notJoined, code]);

  if (loading || storedId === undefined || notJoined) return <Screen><Body>Loading...</Body></Screen>;
  if (!room) return <Gone text="This room doesn't exist any more." />;
  const me = room.players.find((p) => p.id === playerId);
  if (!me) return <Gone text="You're not in this room. The host may have removed you." code={code} />;

  const isDay = room.status === 'playing' && room.phase === 'day';

  return (
    <Screen narrow bg={isDay ? '#4A3B7A' : colors.night}>
      {peeking && (
        <Card color={colors.yellow} style={styles.peek}>
          <Body color={colors.ink} size={14}>Demo: you are peeking at {me.name}'s phone.</Body>
          <CartoonButton small kind="plain" label="Back to host" onPress={() => router.back()} />
        </Card>
      )}
      <View style={styles.header}>
        <Title size={22} color={colors.yellow}>{me.name}</Title>
        <Body color={colors.muted}>Room {room.code}</Body>
      </View>

      {room.status === 'lobby' && <Lobby room={room} />}

      {room.status === 'dealt' && (
        <>
          <Card color={colors.blue} style={{ gap: 4 }}>
            <Title size={24}>Your card is ready!</Title>
            <Body size={14}>
              Peek at it secretly. The host may reshuffle or change roles before the game starts; your card updates by itself.
            </Body>
          </Card>
          {/* key = dealCount: a reshuffle gives a fresh, face-down card */}
          <RoleCard key={room.dealCount} myRole={myRole} />
          <Chip center label={`Card version ${room.dealCount}`} />
        </>
      )}

      {room.status === 'playing' && (
        <>
          <PhaseBanner phase={room.phase} round={room.round} right={room.settings.timersOn ? <TimerText seconds={secondsLeft} color={isDay ? colors.ink : colors.yellow} /> : undefined} />
          {me.isAlive ? (
            <RoleCard myRole={myRole} />
          ) : (
            <Card color={colors.out} style={styles.outCard}>
              <PoofArt size={110} />
              <Title size={40}>YOU ARE OUT</Title>
              <Body style={{ textAlign: 'center' }}>No talking about roles now! You can still watch the game.</Body>
              {myRole && <Chip label={`You were ${ROLE_INFO[myRole.role].name}`} color={ROLE_INFO[myRole.role].color} textColor={colors.ink} />}
            </Card>
          )}
          <WhoIsIn room={room} myId={me.id} />
        </>
      )}

      {room.status === 'ended' && <GameOver room={room} myId={me.id} />}
    </Screen>
  );
}

function Lobby({ room }: { room: RoomState }) {
  return (
    <Card style={{ alignItems: 'center', gap: 12 }}>
      <MoonArt size={80} />
      <Title size={32} style={{ textAlign: 'center' }}>You're in!</Title>
      <Body color={colors.muted} style={{ textAlign: 'center' }}>Waiting for the host to start the game.</Body>
      <View style={styles.names}>
        {room.players.map((p) => (
          <Chip key={p.id} label={p.name} />
        ))}
      </View>
    </Card>
  );
}

/** Everyone's status. Roles only appear for players who are out (if the host allows it). */
function WhoIsIn({ room, myId }: { room: RoomState; myId: string }) {
  const alive = room.players.filter((p) => p.isAlive).length;
  return (
    <Card style={{ gap: 10 }}>
      <Title size={20}>Still in: {alive} of {room.players.length}</Title>
      {room.players.map((p) => (
        <View key={p.id} style={styles.row}>
          <Avatar name={p.name} faded={!p.isAlive} />
          <Body style={[{ flex: 1 }, !p.isAlive && { textDecorationLine: 'line-through', color: colors.muted }]}>
            {p.name}
            {p.id === myId ? ' (you)' : ''}
          </Body>
          {p.isAlive ? (
            <Chip label="Alive" color={colors.green} textColor={colors.ink} />
          ) : (
            <Chip label={p.revealedRole ? `Out · ${ROLE_INFO[p.revealedRole].name}` : 'Out'} color={colors.out} />
          )}
        </View>
      ))}
    </Card>
  );
}

function GameOver({ room, myId }: { room: RoomState; myId: string }) {
  const mafiaWon = room.winner === 'mafia';
  return (
    <Card color={room.winner ? (mafiaWon ? colors.red : colors.green) : colors.panelLight} style={{ alignItems: 'center', gap: 10 }}>
      <RoleArt role={mafiaWon ? 'mafia' : 'villager'} size={120} />
      <Title size={40} color="#fff" style={{ textAlign: 'center' }}>
        {room.winner ? (mafiaWon ? 'MAFIA WINS!' : 'VILLAGE WINS!') : 'GAME ENDED'}
      </Title>
      {room.players.map((p) => (
        <View key={p.id} style={[styles.row, { alignSelf: 'stretch' }]}>
          <Avatar name={p.name} />
          <Body style={{ flex: 1 }} color={colors.ink}>{p.name}{p.id === myId ? ' (you)' : ''}</Body>
          {p.revealedRole && <Chip label={ROLE_INFO[p.revealedRole].name} color={colors.ink} />}
        </View>
      ))}
      <Body color={colors.ink} size={14}>The host can start a new game with the same players.</Body>
    </Card>
  );
}

function Gone({ text, code }: { text: string; code?: string }) {
  return (
    <Screen>
      <Title size={28} style={{ textAlign: 'center', marginTop: 40 }}>{text}</Title>
      <CartoonButton label="Join a room" onPress={() => router.replace(code ? `/join/${code}` : '/join')} style={{ alignSelf: 'center' }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  peek: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 10 },
  names: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  outCard: { alignItems: 'center', gap: 10, width: '100%', maxWidth: 420, alignSelf: 'center' },
});
