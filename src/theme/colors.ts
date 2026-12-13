/**
 * TindaApp Dark Obsidian-Emerald Theme Tokens.
 * Cohesive high-contrast palette enforced across all screens, modals, and sheets.
 */
export const DARK_THEME = {
  // Core surfaces
  background: '#0A0F0E',
  surface: '#131C1A',
  surfaceElevated: '#182421',
  surfaceSubtle: '#0E1614',
  border: '#1F2E2A',
  borderStrong: '#243631',

  // Primary Emerald-Teal accents
  accent: '#14B8A6',
  accentDeep: '#0D9488',
  accentBright: '#2DD4BF',
  accentTranslucent: 'rgba(20, 184, 166, 0.15)',
  accentBorder: 'rgba(45, 212, 191, 0.35)',

  // Text
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  textOnAccent: '#042F2E',

  // Tab bar
  tabInactive: '#8A9B96',

  // Semantic badges (translucent dark-mode pills)
  okBg: 'rgba(16, 185, 129, 0.16)',
  okBorder: 'rgba(52, 211, 153, 0.34)',
  okText: '#34D399',

  warnBg: 'rgba(245, 158, 11, 0.16)',
  warnBorder: 'rgba(251, 191, 36, 0.36)',
  warnText: '#FBBF24',

  dangerBg: 'rgba(244, 63, 94, 0.16)',
  dangerBorder: 'rgba(251, 113, 133, 0.38)',
  dangerText: '#FB7185',
  dangerSolid: '#E11D48',

  infoBg: 'rgba(56, 189, 248, 0.14)',
  infoBorder: 'rgba(56, 189, 248, 0.32)',
  infoText: '#38BDF8',

  // Modals & sheets
  backdrop: 'rgba(3, 7, 6, 0.76)',
  handle: '#2E433E',
} as const;

/** Bottom scroll clearance so content never hides behind the floating tab bar. */
export const FLOATING_TAB_CLEARANCE = 98;
