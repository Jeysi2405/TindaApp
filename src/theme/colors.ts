export type ThemeMode = 'dark' | 'light';

export interface ThemeColors {
  mode: ThemeMode;
  isDark: boolean;

  // Core surfaces
  background: string;
  surfaceSubtle: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;

  // Primary Accent (Emerald Green)
  accent: string;
  accentDeep: string;
  accentBright: string;
  accentWarm: string;
  accentTranslucent: string;
  accentBorder: string;

  // Brand / AI Accent (Warm Amber-Orange)
  brandAmber: string;
  brandOrange: string;
  mlBg: string;
  mlBorder: string;
  mlText: string;

  // Text
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnAccent: string;

  // Tab bar
  tabSurface: string;
  tabBorder: string;
  tabActive: string;
  tabActiveIndicator: string;
  tabInactive: string;

  // Semantic status
  okSolid: string;
  okBg: string;
  okBorder: string;
  okText: string;

  warnSolid: string;
  warnBg: string;
  warnBorder: string;
  warnText: string;

  dangerSolid: string;
  dangerDeep: string;
  dangerBg: string;
  dangerBorder: string;
  dangerText: string;

  infoBg: string;
  infoBorder: string;
  infoText: string;

  // Modals & elevation
  backdrop: string;
  handle: string;
  shadow: string;

  // Unified Bottom Sheet tokens
  sheetSurface: string;
  sheetBorder: string;
  sheetScrim: string;
  sheetAccent: string;
  sheetInputBg: string;
  sheetDivider: string;
}

/**
 * Pitch Black Dark Theme (Default) — Pure #000000 canvas, elevated charcoal
 * cards (#111111–#141414) with 1px #222222 borders, crisp #F8FAFC primary text,
 * #94A3B8 secondary text, and #10B981 emerald green accents.
 */
export const PITCH_BLACK_THEME: ThemeColors = {
  mode: 'dark',
  isDark: true,

  background: '#000000',
  surfaceSubtle: '#0B0B0B',
  surface: '#111111',
  surfaceElevated: '#171717',
  border: '#222222',
  borderStrong: '#2E2E2E',

  accent: '#10B981',
  accentDeep: '#059669',
  accentBright: '#34D399',
  accentWarm: '#E11D48',
  accentTranslucent: 'rgba(16, 185, 129, 0.16)',
  accentBorder: 'rgba(16, 185, 129, 0.42)',

  brandAmber: '#F59E0B',
  brandOrange: '#FB923C',
  mlBg: 'rgba(245, 158, 11, 0.16)',
  mlBorder: 'rgba(251, 146, 60, 0.42)',
  mlText: '#FB923C',

  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  textOnAccent: '#FFFFFF',

  tabSurface: '#161618',
  tabBorder: 'rgba(255, 255, 255, 0.08)',
  tabActive: '#10B981',
  tabActiveIndicator: 'rgba(255, 255, 255, 0.12)',
  tabInactive: '#71717A',

  okSolid: '#10B981',
  okBg: 'rgba(16, 185, 129, 0.16)',
  okBorder: 'rgba(16, 185, 129, 0.36)',
  okText: '#34D399',

  warnSolid: '#F59E0B',
  warnBg: 'rgba(245, 158, 11, 0.16)',
  warnBorder: 'rgba(245, 158, 11, 0.38)',
  warnText: '#FBBF24',

  dangerSolid: '#E11D48',
  dangerDeep: '#BE123C',
  dangerBg: 'rgba(225, 29, 72, 0.16)',
  dangerBorder: 'rgba(244, 63, 94, 0.40)',
  dangerText: '#FB7185',

  infoBg: 'rgba(56, 189, 248, 0.14)',
  infoBorder: 'rgba(56, 189, 248, 0.34)',
  infoText: '#38BDF8',

  backdrop: 'rgba(0, 0, 0, 0.72)',
  handle: 'rgba(148, 163, 184, 0.36)',
  shadow: '#000000',

  sheetSurface: '#121212',
  sheetBorder: '#242424',
  sheetScrim: 'rgba(0, 0, 0, 0.72)',
  sheetAccent: '#10B981',
  sheetInputBg: '#1C1C1C',
  sheetDivider: '#242424',
};

/**
 * Light Theme — Soft off-white #F8FAFC canvas, pure white #FFFFFF cards with
 * hairline #E2E8F0 borders, dark slate #0F172A primary text, #64748B secondary
 * text, and #059669 / #10B981 emerald green accents.
 */
export const LIGHT_THEME: ThemeColors = {
  mode: 'light',
  isDark: false,

  background: '#F8FAFC',
  surfaceSubtle: '#F1F5F9',
  surface: '#FFFFFF',
  surfaceElevated: '#F1F5F9',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',

  accent: '#10B981',
  accentDeep: '#059669',
  accentBright: '#059669',
  accentWarm: '#E11D48',
  accentTranslucent: 'rgba(5, 150, 105, 0.12)',
  accentBorder: 'rgba(5, 150, 105, 0.35)',

  brandAmber: '#D97706',
  brandOrange: '#EA580C',
  mlBg: 'rgba(245, 158, 11, 0.14)',
  mlBorder: 'rgba(217, 119, 6, 0.36)',
  mlText: '#B45309',

  textPrimary: '#0F172A',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  textOnAccent: '#FFFFFF',

  tabSurface: '#FFFFFF',
  tabBorder: 'rgba(15, 23, 42, 0.06)',
  tabActive: '#059669',
  tabActiveIndicator: 'rgba(5, 150, 105, 0.12)',
  tabInactive: '#64748B',

  okSolid: '#10B981',
  okBg: 'rgba(16, 185, 129, 0.12)',
  okBorder: 'rgba(16, 185, 129, 0.30)',
  okText: '#047857',

  warnSolid: '#F59E0B',
  warnBg: 'rgba(245, 158, 11, 0.14)',
  warnBorder: 'rgba(217, 119, 6, 0.34)',
  warnText: '#B45309',

  dangerSolid: '#E11D48',
  dangerDeep: '#BE123C',
  dangerBg: 'rgba(225, 29, 72, 0.10)',
  dangerBorder: 'rgba(225, 29, 72, 0.28)',
  dangerText: '#BE123C',

  infoBg: 'rgba(14, 165, 233, 0.12)',
  infoBorder: 'rgba(14, 165, 233, 0.30)',
  infoText: '#0369A1',

  backdrop: 'rgba(15, 23, 42, 0.45)',
  handle: '#CBD5E1',
  shadow: '#0F172A',

  sheetSurface: '#FFFFFF',
  sheetBorder: '#E2E8F0',
  sheetScrim: 'rgba(15, 23, 42, 0.45)',
  sheetAccent: '#059669',
  sheetInputBg: '#F1F5F9',
  sheetDivider: '#E2E8F0',
};

/** Default Pitch Black Dark theme export. */
export const DARK_THEME = PITCH_BLACK_THEME;

export function getThemeColors(mode: ThemeMode): ThemeColors {
  return mode === 'light' ? LIGHT_THEME : PITCH_BLACK_THEME;
}

/** Deterministic category dot color for TindaMind POS product cards. */
const CATEGORY_DOT_PALETTE = [
  '#3B82F6', // blue
  '#F59E0B', // amber
  '#10B981', // emerald
  '#8B5CF6', // violet
  '#EC4899', // pink
  '#06B6D4', // cyan
  '#F97316', // orange
] as const;

const KNOWN_CATEGORY_DOTS: Record<string, string> = {
  beverages: '#3B82F6',
  'canned goods': '#F59E0B',
  'instant noodles': '#F97316',
  snacks: '#8B5CF6',
  'cooking essentials': '#10B981',
  'household & care': '#06B6D4',
  rice: '#EAB308',
  dairy: '#38BDF8',
};

export function getCategoryDotColor(category: string): string {
  const key = category.trim().toLowerCase();
  if (KNOWN_CATEGORY_DOTS[key]) {
    return KNOWN_CATEGORY_DOTS[key];
  }
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_DOT_PALETTE[hash % CATEGORY_DOT_PALETTE.length];
}

/** Bottom scroll clearance (136dp) so content scrolls cleanly behind the raised 66dp floating dock. */
export const FLOATING_TAB_CLEARANCE = 136;
