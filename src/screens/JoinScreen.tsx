/**
 * Join screen: the player types the 4-letter code and their name.
 * Scanning the host's QR code opens /join/KQ7M, so the code is already filled in.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { backend } from '../game/backend';
import { myPlayerIn } from '../game/identity';
import { Body, CartoonButton, Card, ErrorText, Screen, Title } from '../ui/components';
import { colors, fonts } from '../ui/theme';

export function JoinScreen({ initialCode = "" }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode.toUpperCase().slice(0, 4));
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = code.length === 4 && name.trim().length > 0;

  // Came from a QR code but this phone already joined that room? Go straight back in.
  useEffect(() => {
    if (initialCode.length !== 4) return;
    backend
      .getRoom(initialCode)
      .then((room) => {
        if (room?.youPlayerId) router.replace(`/play/${room.code}`);
      })
      .catch(() => {});
  }, [initialCode]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const room = await backend.getRoom(code);
      if (!room && backend.mode === 'local') throw new Error('No room with that code in this browser.');
      const playerId = await backend.joinRoom(code, name);
      await myPlayerIn.set(code, playerId); // remember me, so a refresh keeps me in the room
      router.replace(`/play/${code}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen narrow>
      <View style={{ alignItems: 'center', gap: 6, marginTop: 20 }}>
        <Title size={44} color={colors.yellow}>JOIN THE GAME</Title>
        <Body color={colors.muted}>Ask the host for the room code.</Body>
      </View>

      <Card style={styles.form}>
        <Body>Room code</Body>
        <TextInput
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
          placeholder="KQ7M"
          placeholderTextColor={colors.out}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={4}
          style={styles.codeInput}
        />
        <Body>Your name</Body>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="e.g. Deva"
          placeholderTextColor={colors.out}
          maxLength={20}
          style={styles.nameInput}
          onSubmitEditing={() => ready && join()}
        />
        <ErrorText message={error} />
        <CartoonButton label={busy ? 'Joining...' : 'Join'} onPress={join} disabled={!ready || busy} />
      </Card>
      <CartoonButton label="Back" kind="plain" small onPress={() => router.replace('/')} style={{ alignSelf: 'center' }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 10, width: '100%', maxWidth: 440, alignSelf: 'center' },
  codeInput: {
    fontFamily: fonts.title,
    fontSize: 48,
    letterSpacing: 16,
    textAlign: 'center',
    color: colors.ink,
    backgroundColor: colors.yellow,
    borderWidth: 3,
    borderColor: colors.ink,
    borderRadius: 18,
    paddingVertical: 10,
  },
  nameInput: {
    fontFamily: 'Nunito_700Bold',
    fontSize: 18,
    color: colors.ink,
    backgroundColor: '#fff',
    borderWidth: 3,
    borderColor: colors.ink,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
});
