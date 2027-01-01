/**
 * Home screen: two big choices.
 *   Create room -> you are the HOST (narrator, doesn't play)
 *   Join room   -> you are a PLAYER
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { backend } from '../game/backend';
import { DEFAULT_SETTINGS } from '../game/types';
import { Body, CartoonButton, Card, Chip, ErrorText, Screen, Title } from '../ui/components';
import { MoonArt, RoleArt } from '../ui/RoleArt';
import { colors } from '../ui/theme';

export default function Home() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function createRoom() {
    setBusy(true);
    setError(null);
    try {
      const code = await backend.createRoom(DEFAULT_SETTINGS);
      router.push(`/host/${code}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={styles.hero}>
        <MoonArt size={90} />
        <Title size={64} color={colors.yellow} style={{ textAlign: 'center' }}>MAFIA NIGHT</Title>
        <Body size={18} style={{ textAlign: 'center' }}>Shout. Argue. Convince. The app just keeps score.</Body>
        <View style={styles.cast}>
          {(['mafia', 'doctor', 'police', 'villager'] as const).map((r) => (
            <RoleArt key={r} role={r} size={70} />
          ))}
        </View>
      </View>

      <View style={styles.choices}>
        <Card style={styles.choice}>
          <Title size={26}>I'm the host</Title>
          <Body color={colors.muted} size={14}>Set up the game, see every role and mark who is out.</Body>
          <CartoonButton label={busy ? 'Creating...' : 'Create room'} onPress={createRoom} disabled={busy} />
        </Card>
        <Card style={styles.choice}>
          <Title size={26}>I'm playing</Title>
          <Body color={colors.muted} size={14}>Type the room code the host shows you.</Body>
          <CartoonButton label="Join room" kind="night" onPress={() => router.push('/join')} />
        </Card>
      </View>
      <ErrorText message={error} />

      <View style={{ alignItems: 'center', gap: 6 }}>
        {/* small badge that says which backend is running */}
        {backend.mode === 'local' ? (
          <>
            <Chip center label="Local demo mode" color={colors.yellow} textColor={colors.ink} />
            <Body color={colors.muted} size={13} style={{ textAlign: 'center' }}>
              No server yet: everything stays in this browser. Open more tabs to play as the host and players.
            </Body>
          </>
        ) : (
          <Chip center label="Online" color={colors.green} textColor={colors.ink} />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 10, paddingTop: 20 },
  cast: { flexDirection: 'row', gap: 4, marginTop: 8 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, justifyContent: 'center' },
  choice: { flexGrow: 1, flexBasis: 280, maxWidth: 440, gap: 10 },
});
