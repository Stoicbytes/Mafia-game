/**
 * components.tsx: the small building blocks every screen uses.
 * Keeping them here means every screen gets the same cartoon look.
 */
import { useRef, type ReactNode } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, sticker } from './theme';
import { MoonArt, SunArt } from './RoleArt';
import type { Phase } from '../game/types';

// ---------- Page wrapper ----------
export function Screen({ children, bg = colors.night, scroll = true, narrow }: { children: ReactNode; bg?: string; scroll?: boolean; narrow?: boolean }) {
  // narrow = phone-sized column (player screens), otherwise wide for the host's laptop.
  const inner = <View style={[styles.inner, narrow && { maxWidth: 520 }]}>{children}</View>;
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: bg }]}>
      {scroll ? <ScrollView contentContainerStyle={styles.scroll}>{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

// ---------- Text ----------
export function Title({ children, size = 36, color = colors.text, style }: { children: ReactNode; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  return (
    <Text
      style={[
        { fontFamily: fonts.title, fontSize: size, color, lineHeight: size * 1.1, letterSpacing: 1 },
        // A hard ink shadow behind the letters = comic-book title.
        { textShadowColor: colors.ink, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0.1 },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function Body({ children, color = colors.text, size = 16, style, numberOfLines }: { children: ReactNode; color?: string; size?: number; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  return <Text numberOfLines={numberOfLines} style={[{ fontFamily: fonts.body, color, fontSize: size, lineHeight: size * 1.4 }, style]}>{children}</Text>;
}

// ---------- Sticker card ----------
export function Card({ children, color = colors.panel, style }: { children: ReactNode; color?: string; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, { backgroundColor: color }, style]}>{children}</View>;
}

// ---------- Big bouncy button ----------
type ButtonKind = 'primary' | 'danger' | 'plain' | 'night';
const BUTTON_COLORS: Record<ButtonKind, { bg: string; fg: string }> = {
  primary: { bg: colors.yellow, fg: colors.ink },
  danger: { bg: colors.red, fg: '#fff' },
  plain: { bg: colors.panelLight, fg: colors.text },
  night: { bg: colors.blue, fg: '#fff' },
};

export function CartoonButton({
  label,
  onPress,
  kind = 'primary',
  disabled,
  small,
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  // Squash a little when pressed, spring back when released.
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, friction: 4 }).start();
  const c = BUTTON_COLORS[kind];
  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={onPress}
        onPressIn={() => to(0.94)}
        onPressOut={() => to(1)}
        style={[
          styles.button,
          small && styles.buttonSmall,
          { backgroundColor: c.bg, opacity: disabled ? 0.45 : 1 },
        ]}
      >
        <Text style={[styles.buttonText, small && { fontSize: 15 }, { color: c.fg }]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

// ---------- Number stepper  [ - ] 3 [ + ] ----------
export function Stepper({ value, onChange, min = 0, max = 30, step = 1, suffix = '' }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string }) {
  return (
    <View style={styles.row}>
      <RoundIcon label="−" onPress={() => onChange(Math.max(min, value - step))} disabled={value <= min} />
      <Text style={styles.stepValue}>
        {value}
        {suffix}
      </Text>
      <RoundIcon label="+" onPress={() => onChange(Math.min(max, value + step))} disabled={value >= max} />
    </View>
  );
}

function RoundIcon({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.roundIcon, disabled && { opacity: 0.35 }]} accessibilityRole="button">
      <Text style={styles.roundIconText}>{label}</Text>
    </Pressable>
  );
}

// ---------- On/off switch ----------
export function Toggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[styles.toggle, { backgroundColor: value ? colors.green : colors.out, opacity: disabled ? 0.4 : 1 }]}
    >
      <View style={[styles.knob, { alignSelf: value ? 'flex-end' : 'flex-start' }]} />
    </Pressable>
  );
}

/** A labelled row in a settings list: label on the left, control on the right. */
export function SettingRow({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.settingRow}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Body size={16}>{label}</Body>
        {hint ? <Body size={13} color={colors.muted}>{hint}</Body> : null}
      </View>
      {children}
    </View>
  );
}

// ---------- Small pill label ----------
export function Chip({ label, color = colors.panelLight, textColor = colors.text, center }: { label: string; color?: string; textColor?: string; center?: boolean }) {
  return (
    <View style={[styles.chip, { backgroundColor: color }, center && { alignSelf: 'center' }]}>
      <Text style={[styles.chipText, { color: textColor }]}>{label}</Text>
    </View>
  );
}

// ---------- Letter avatar ----------
const AVATAR_COLORS = ['#F472B6', '#A78BFA', '#34D399', '#FBBF24', '#60A5FA', '#F87171', '#2DD4BF', '#FB923C'];
export function Avatar({ name, faded }: { name: string; faded?: boolean }) {
  const color = AVATAR_COLORS[[...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % AVATAR_COLORS.length];
  return (
    <View style={[styles.avatar, { backgroundColor: faded ? colors.out : color }]}>
      <Text style={styles.avatarText}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

// ---------- Night / Day banner ----------
export function PhaseBanner({ phase, round, right }: { phase: Phase | null; round: number; right?: ReactNode }) {
  const isNight = phase !== 'day';
  return (
    <Card color={isNight ? colors.blue : colors.dayBg} style={styles.banner}>
      {isNight ? <MoonArt size={54} /> : <SunArt size={54} />}
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Title size={30} color={isNight ? colors.text : colors.ink} style={!isNight && { textShadowColor: '#fff' }}>
          {isNight ? `Night ${round}` : `Day ${round}`}
        </Title>
        <Body size={14} color={isNight ? colors.text : colors.ink}>
          {isNight ? 'Everyone close your eyes...' : 'Shout, argue and convince!'}
        </Body>
      </View>
      {right}
    </Card>
  );
}

/** mm:ss text for the optional timer. */
export function TimerText({ seconds, color = colors.yellow }: { seconds: number | null; color?: string }) {
  if (seconds === null) return null;
  const m = Math.floor(seconds / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return <Title size={34} color={seconds === 0 ? colors.red : color}>{seconds === 0 ? "Time's up!" : `${m}:${s}`}</Title>;
}

export function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.error}>
      <Body size={14} color="#fff">{message}</Body>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1 },
  inner: { flex: 1, width: '100%', maxWidth: 1200, alignSelf: 'center', padding: 18, gap: 16 },
  card: { ...sticker, padding: 16 },
  button: { ...sticker, borderRadius: 20, paddingVertical: 16, paddingHorizontal: 22, alignItems: 'center', minHeight: 56, justifyContent: 'center' },
  buttonSmall: { paddingVertical: 10, paddingHorizontal: 14, minHeight: 44, borderRadius: 16, boxShadow: `3px 3px 0px ${colors.ink}` },
  buttonText: { fontFamily: fonts.title, fontSize: 20, letterSpacing: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepValue: { fontFamily: fonts.title, fontSize: 24, color: colors.text, minWidth: 44, textAlign: 'center' },
  roundIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.yellow, borderWidth: 3, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', boxShadow: `2px 2px 0px ${colors.ink}` },
  roundIconText: { fontFamily: fonts.bodyHeavy, fontSize: 24, color: colors.ink, marginTop: -2 },
  toggle: { width: 62, height: 36, borderRadius: 18, borderWidth: 3, borderColor: colors.ink, padding: 3, justifyContent: 'center' },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff', borderWidth: 2, borderColor: colors.ink },
  settingRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: 'rgba(14,14,26,0.35)' },
  chip: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 2, borderColor: colors.ink },
  chipText: { fontFamily: fonts.bodyHeavy, fontSize: 13 },
  avatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.title, fontSize: 20, color: colors.ink, marginTop: 2 },
  banner: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  error: { backgroundColor: colors.red, borderWidth: 3, borderColor: colors.ink, borderRadius: 14, padding: 10 },
});
