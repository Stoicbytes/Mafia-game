/**
 * RoleArt.tsx: hand-drawn cartoon characters made of simple SVG shapes.
 * Every shape has a thick dark outline (stroke) for the comic-book look.
 *
 *   <RoleArt role="mafia" size={140} />
 *   <MoonArt size={48} />   <SunArt size={48} />
 */
import Svg, { Circle, Ellipse, Path, Rect, G, Text as SvgText } from 'react-native-svg';
import type { Role } from '../game/types';
import { colors } from './theme';

const INK = colors.ink;
const SKIN = '#F2C29B';
const W = 4; // outline width

/** A round face with cheeks; each character adds a hat and details on top. */
function Face({ eyes = 'open' }: { eyes?: 'open' | 'sleepy' }) {
  return (
    <G>
      <Circle cx={60} cy={68} r={34} fill={SKIN} stroke={INK} strokeWidth={W} />
      <Circle cx={42} cy={78} r={6} fill="#F08C8C" opacity={0.6} />
      <Circle cx={78} cy={78} r={6} fill="#F08C8C" opacity={0.6} />
      {eyes === 'open' ? (
        <G>
          <Circle cx={48} cy={66} r={4.5} fill={INK} />
          <Circle cx={72} cy={66} r={4.5} fill={INK} />
        </G>
      ) : (
        <G>
          <Path d="M41 67 q7 6 14 0" stroke={INK} strokeWidth={W} fill="none" strokeLinecap="round" />
          <Path d="M65 67 q7 6 14 0" stroke={INK} strokeWidth={W} fill="none" strokeLinecap="round" />
        </G>
      )}
    </G>
  );
}

function Mafia() {
  return (
    <G>
      <Face />
      {/* black eye mask */}
      <Path d="M30 62 q30 -12 60 0 q-2 14 -14 12 q-8 -2 -16 -2 q-8 0 -16 2 q-12 2 -14 -12z" fill={INK} />
      <Circle cx={48} cy={66} r={3} fill="#fff" />
      <Circle cx={72} cy={66} r={3} fill="#fff" />
      {/* sneaky smirk */}
      <Path d="M50 86 q12 6 22 -4" stroke={INK} strokeWidth={W} fill="none" strokeLinecap="round" />
      {/* fedora */}
      <Ellipse cx={60} cy={42} rx={46} ry={9} fill="#2A2A3A" stroke={INK} strokeWidth={W} />
      <Path d="M34 41 q2 -28 26 -28 q24 0 26 28z" fill="#2A2A3A" stroke={INK} strokeWidth={W} />
      <Rect x={35} y={32} width={50} height={7} fill={colors.red} stroke={INK} strokeWidth={3} />
    </G>
  );
}

function Doctor() {
  return (
    <G>
      <Face />
      <Path d="M48 86 q12 8 24 0" stroke={INK} strokeWidth={W} fill="none" strokeLinecap="round" />
      {/* head band with mirror */}
      <Path d="M27 52 q33 -16 66 0" stroke="#E5E7EB" strokeWidth={7} fill="none" />
      <Circle cx={60} cy={40} r={11} fill="#E0F2FE" stroke={INK} strokeWidth={W} />
      <Circle cx={60} cy={40} r={4} fill="#fff" />
      {/* bandage plaster on cheek */}
      <G rotation={-20} origin="84, 82">
        <Rect x={76} y={78} width={18} height={8} rx={3} fill="#FDE68A" stroke={INK} strokeWidth={2.5} />
      </G>
      {/* green cross badge */}
      <Circle cx={96} cy={100} r={15} fill={colors.green} stroke={INK} strokeWidth={W} />
      <Path d="M96 91 v18 M87 100 h18" stroke="#fff" strokeWidth={5} strokeLinecap="round" />
    </G>
  );
}

function Police() {
  return (
    <G>
      <Face />
      {/* moustache */}
      <Path d="M46 82 q7 -6 14 0 q7 -6 14 0 q-7 6 -14 2 q-7 4 -14 -2z" fill="#5B3A29" stroke={INK} strokeWidth={2.5} />
      <Path d="M52 92 q8 4 16 0" stroke={INK} strokeWidth={3} fill="none" strokeLinecap="round" />
      {/* police cap */}
      <Path d="M26 50 q2 -34 34 -34 q32 0 34 34z" fill="#1E40AF" stroke={INK} strokeWidth={W} />
      <Path d="M22 52 q38 -10 76 0 q-2 8 -38 8 q-36 0 -38 -8z" fill="#111827" stroke={INK} strokeWidth={W} />
      {/* gold star badge */}
      <Path
        d="M60 22 l4 8 9 1 -7 6 2 9 -8 -5 -8 5 2 -9 -7 -6 9 -1z"
        fill={colors.yellow}
        stroke={INK}
        strokeWidth={2.5}
        strokeLinejoin="round"
      />
    </G>
  );
}

function Villager() {
  return (
    <G>
      <Face eyes="sleepy" />
      <Ellipse cx={60} cy={88} rx={6} ry={4} fill={INK} />
      {/* droopy night cap */}
      <Path d="M26 52 q4 -34 34 -36 q30 -2 40 30 q4 14 -4 20 q-4 -20 -12 -22 q8 10 -58 8z" fill="#7C5CFF" stroke={INK} strokeWidth={W} strokeLinejoin="round" />
      <Circle cx={96} cy={68} r={8} fill="#fff" stroke={INK} strokeWidth={W} />
      <Path d="M25 52 q35 -12 70 0" stroke="#fff" strokeWidth={8} fill="none" />
      {/* zzz */}
      <SvgText x={100} y={30} fontSize={18} fontWeight="900" fill={colors.text} stroke={INK} strokeWidth={1}>
        z
      </SvgText>
      <SvgText x={108} y={16} fontSize={13} fontWeight="900" fill={colors.text} stroke={INK} strokeWidth={1}>
        z
      </SvgText>
    </G>
  );
}

const ART: Record<Role, () => React.JSX.Element> = { mafia: Mafia, doctor: Doctor, police: Police, villager: Villager };

export function RoleArt({ role, size = 120 }: { role: Role; size?: number }) {
  const Art = ART[role];
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Art />
    </Svg>
  );
}

/** Smiling crescent moon. */
export function MoonArt({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path d="M62 8 a42 42 0 1 0 30 62 a34 34 0 1 1 -30 -62z" fill={colors.yellow} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      <Circle cx={40} cy={48} r={4} fill={INK} />
      <Path d="M34 64 q8 7 16 0" stroke={INK} strokeWidth={4} fill="none" strokeLinecap="round" />
      <Circle cx={30} cy={58} r={5} fill="#F08C8C" opacity={0.6} />
    </Svg>
  );
}

/** Grinning sun with chunky rays. */
export function SunArt({ size = 48 }: { size?: number }) {
  const rays = Array.from({ length: 8 }, (_, i) => i * 45);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {rays.map((deg) => (
        <G key={deg} rotation={deg} origin="50, 50">
          <Rect x={45} y={2} width={10} height={18} rx={5} fill={colors.yellow} stroke={INK} strokeWidth={4} />
        </G>
      ))}
      <Circle cx={50} cy={50} r={27} fill={colors.yellow} stroke={INK} strokeWidth={5} />
      <Circle cx={41} cy={46} r={3.5} fill={INK} />
      <Circle cx={59} cy={46} r={3.5} fill={INK} />
      <Path d="M39 57 q11 10 22 0" stroke={INK} strokeWidth={4} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

/** Grey "poof" cloud shown on players who are out. */
export function PoofArt({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path
        d="M22 70 a16 16 0 0 1 4 -31 a20 20 0 0 1 36 -10 a16 16 0 0 1 24 16 a14 14 0 0 1 -4 27z"
        fill="#C7C9D9"
        stroke={INK}
        strokeWidth={5}
        strokeLinejoin="round"
      />
      <Path d="M38 50 l8 8 M46 50 l-8 8 M58 50 l8 8 M66 50 l-8 8" stroke={INK} strokeWidth={4} strokeLinecap="round" />
    </Svg>
  );
}
