/**
 * _layout.tsx: wraps EVERY screen.
 * Loads the cartoon fonts, then shows the screens in a Stack (no headers,
 * each screen draws its own title).
 *
 * Expo Router: every file in src/app/ is a screen, and its file name is its URL:
 *   index.tsx          -> /            (home)
 *   join.tsx           -> /join        (player types the code)
 *   host/[code].tsx    -> /host/KQ7M   (host dashboard)
 *   play/[code].tsx    -> /play/KQ7M   (player's phone)
 */
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { useFonts } from 'expo-font';
// Import only the 3 font files we use (importing the whole package would bundle every weight).
import { LuckiestGuy_400Regular } from '@expo-google-fonts/luckiest-guy/400Regular';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_900Black } from '@expo-google-fonts/nunito/900Black';
import { colors } from '../ui/theme';

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ LuckiestGuy_400Regular, Nunito_700Bold, Nunito_900Black });

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.night, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.yellow} size="large" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.night }, animation: 'fade' }} />
    </>
  );
}
