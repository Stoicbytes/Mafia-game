/**
 * RoleCard.tsx: the secret role card.
 * HOLD to flip it and see your role; LET GO and it flips back,
 * so a neighbour can't read it by glancing at your phone.
 */
import { useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import type { MyRole } from '../game/types';
import { colors, ROLE_INFO, sticker } from './theme';
import { MoonArt, RoleArt } from './RoleArt';
import { Body, Title } from './components';

export function RoleCard({ myRole }: { myRole: MyRole | null }) {
  const flip = useRef(new Animated.Value(0)).current; // 0 = face down, 1 = face up
  const [holding, setHolding] = useState(false);

  const animateTo = (toValue: number) =>
    Animated.spring(flip, { toValue, friction: 6, tension: 80, useNativeDriver: true }).start();

  // Front turns 0 -> 90 deg and disappears; the back turns -90 -> 0 deg and appears.
  const frontRotate = flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '90deg', '90deg'] });
  const backRotate = flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-90deg', '-90deg', '0deg'] });
  const frontOpacity = flip.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] });
  const backOpacity = flip.interpolate({ inputRange: [0, 0.5, 0.51, 1], outputRange: [0, 0, 1, 1] });
  const pop = flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.06, 1] });

  const info = myRole ? ROLE_INFO[myRole.role] : null;

  return (
    <View style={{ alignItems: 'center', gap: 14 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hold to see your role"
        onPressIn={() => {
          setHolding(true);
          animateTo(1);
        }}
        onPressOut={() => {
          setHolding(false);
          animateTo(0);
        }}
        disabled={!myRole}
      >
        <Animated.View style={{ transform: [{ scale: pop }] }}>
          {/* FACE DOWN */}
          <Animated.View
            style={[styles.card, styles.back, { opacity: frontOpacity, transform: [{ perspective: 900 }, { rotateY: frontRotate }] }]}
          >
            <MoonArt size={90} />
            <Title size={64} color={colors.yellow}>?</Title>
            <Title size={24}>Hold to reveal</Title>
            <Body size={14}>Hide your screen first!</Body>
          </Animated.View>

          {/* FACE UP */}
          <Animated.View
            style={[
              styles.card,
              StyleSheet.absoluteFill,
              { backgroundColor: info?.color ?? colors.panel, opacity: backOpacity, transform: [{ perspective: 900 }, { rotateY: backRotate }] },
            ]}
          >
            {myRole && info && (
              <>
                <View style={styles.artBubble}>
                  <RoleArt role={myRole.role} size={130} />
                </View>
                <Title size={40} color="#fff">{info.name.toUpperCase()}</Title>
                <Body color={colors.ink} size={15} style={{ textAlign: 'center' }}>{info.mission}</Body>
                {myRole.role === 'mafia' && (
                  <View style={styles.fellow}>
                    <Body size={14} color="#fff">
                      {myRole.fellowMafia.length ? `Your team: ${myRole.fellowMafia.join(', ')}` : 'You are the only Mafia. Good luck!'}
                    </Body>
                  </View>
                )}
              </>
            )}
          </Animated.View>
        </Animated.View>
      </Pressable>
      <Body color={colors.muted} size={14}>
        {holding ? 'Let go to hide it.' : myRole ? 'Press and hold the card.' : 'Dealing cards...'}
      </Body>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    ...sticker,
    width: 290,
    height: 400,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    gap: 8,
    backfaceVisibility: 'hidden',
  },
  back: { backgroundColor: colors.blue },
  artBubble: { backgroundColor: 'rgba(255,255,255,0.85)', borderRadius: 90, borderWidth: 3, borderColor: colors.ink, padding: 6 },
  fellow: { backgroundColor: colors.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, marginTop: 4 },
});
