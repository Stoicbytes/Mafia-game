/**
 * Host dashboard (/host/KQ7M). Two tabs:
 *   Setup -> lobby and rules (before the game)
 *   Live  -> night/day and who is out (during the game)
 * Only the device that created the room may use it.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { backend } from '../../game/backend';
import { useRoom } from '../../game/useRoom';
import { Body, CartoonButton, Screen, Title } from '../../ui/components';
import { colors, fonts } from '../../ui/theme';
import { MoonArt } from '../../ui/RoleArt';
import { SetupTab } from '../../screens/host/SetupTab';
import { LiveTab } from '../../screens/host/LiveTab';
import { Text } from 'react-native';

export default function HostDashboard() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { room, loading } = useRoom(code);
  const [myId, setMyId] = useState<string | null>(null);
  useEffect(() => {
    backend.getMyId().then(setMyId);
  }, []);

  if (loading || !myId) return <Screen><Body>Loading room...</Body></Screen>;
  if (!room) return <Message text="That room doesn't exist." />;
  if (room.hostId !== myId) return <Message text="Only the host's device can open this dashboard." />;

  const tab = room.status === 'lobby' ? 'setup' : 'live';

  return (
    <Screen bg={room.status !== 'lobby' && room.phase === 'day' ? '#3B2F5C' : colors.night}>
      <View style={styles.top}>
        <Pressable onPress={() => router.replace('/')} style={styles.brand}>
          <MoonArt size={40} />
          <Title size={28} color={colors.yellow}>MAFIA</Title>
        </Pressable>
        <View style={styles.tabs}>
          <TabLabel label="Setup" active={tab === 'setup'} />
          <TabLabel label="Live game" active={tab === 'live'} />
        </View>
        <Body color={colors.muted}>Room {room.code}</Body>
      </View>
      {tab === 'setup' ? <SetupTab room={room} /> : <LiveTab room={room} />}
    </Screen>
  );
}

/** Tabs follow the game: Setup in the lobby, Live once it starts. */
function TabLabel({ label, active }: { label: string; active: boolean }) {
  return (
    <View style={[styles.tab, active && styles.tabActive]}>
      <Text style={[styles.tabText, active && { color: colors.ink }]}>{label}</Text>
    </View>
  );
}

function Message({ text }: { text: string }) {
  return (
    <Screen>
      <Title size={28} style={{ textAlign: 'center', marginTop: 40 }}>{text}</Title>
      <CartoonButton label="Home" onPress={() => router.replace('/')} style={{ alignSelf: 'center' }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 3, borderColor: colors.ink, backgroundColor: colors.panel },
  tabActive: { backgroundColor: colors.yellow },
  tabText: { fontFamily: fonts.bodyHeavy, color: colors.muted, fontSize: 14 },
});
