/**
 * theme.ts: colours, fonts and role info in ONE place.
 * Change a colour here and the whole app follows.
 * Colours come from the "UI design" section of the plan doc (cartoon night village).
 */
import type { Role } from '../game/types';

export const colors = {
  night: '#1B1F3B', // page background (cartoon night navy)
  panel: '#2B2F5C', // cards and panels (soft indigo)
  panelLight: '#3A3F75',
  ink: '#0E0E1A', // thick outlines and hard shadows
  text: '#EDEDF2',
  muted: '#9A9AB0',
  red: '#FF4D5E', // Mafia, danger
  yellow: '#FFD23F', // day, main buttons
  blue: '#3A4BA8', // night tint
  green: '#4ADE80', // Doctor
  sky: '#38BDF8', // Police
  villager: '#F4A261', // Villager (warm orange)
  out: '#5B5E7A', // eliminated players
  dayBg: '#FFB84D',
};

export const fonts = {
  title: 'LuckiestGuy_400Regular', // chunky cartoon headings
  body: 'Nunito_700Bold',
  bodyHeavy: 'Nunito_900Black',
};

/** Thick outline + hard offset "sticker" shadow. Spread this into a style. */
export const sticker = {
  borderWidth: 3,
  borderColor: colors.ink,
  borderRadius: 24,
  boxShadow: `5px 5px 0px ${colors.ink}`,
} as const;

export const ROLE_INFO: Record<Role, { name: string; color: string; mission: string }> = {
  mafia: { name: 'Mafia', color: colors.red, mission: 'Each night, secretly pick one player to knock out with your team.' },
  doctor: { name: 'Doctor', color: colors.green, mission: 'Each night, point at one player to save from the Mafia.' },
  police: { name: 'Police', color: colors.sky, mission: 'Each night, point at one player. The host shows you if they are Mafia.' },
  villager: { name: 'Villager', color: colors.villager, mission: 'Sleep at night. By day, shout, argue and find the Mafia!' },
};
