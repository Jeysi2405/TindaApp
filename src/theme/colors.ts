/**
 * TindaApp Dark Warm-Charcoal & Logo Orange Theme Tokens.
 * Sampled directly from the TindaApp orange storefront icon (#FF412B -> #FF6316 -> #FF8700).
 */
export const DARK_THEME = {
  // Core surfaces (warm obsidian charcoal)
  background: '#0E0B09',
  surface: '#171310',
  surfaceElevated: '#211B17',
  surfaceSubtle: '#120E0C',
  border: '#2C241E',
  borderStrong: '#3D3129',

  // Primary Logo Orange accents
  accent: '#FF6316',
  accentDeep: '#EA580C',
  accentBright: '#FF8A3D',
  accentWarm: '#FF4B2B',
  accentTranslucent: 'rgba(255, 99, 22, 0.16)',
  accentBorder: 'rgba(255, 138, 61, 0.36)',

  // Text
  textPrimary: '#FAF7F5',
  textSecondary: '#A89E96',
  textMuted: '#756B63',
  textOnAccent: '#FFFFFF',

  // Tab bar
  tabInactive: '#8F847B',

  // Semantic badges (translucent dark-mode pills, distinct from primary orange)
  okBg: 'rgba(16, 185, 129, 0.16)',
  okBorder: 'rgba(52, 211, 153, 0.34)',
  okText: '#34D399',

  warnBg: 'rgba(245, 158, 11, 0.16)',
  warnBorder: 'rgba(251, 191, 36, 0.38)',
  warnText: '#FBBF24',

  dangerBg: 'rgba(244, 63, 94, 0.16)',
  dangerBorder: 'rgba(251, 113, 133, 0.38)',
  dangerText: '#FB7185',
  dangerSolid: '#E11D48',

  infoBg: 'rgba(56, 189, 248, 0.14)',
  infoBorder: 'rgba(56, 189, 248, 0.32)',
  infoText: '#38BDF8',

  // Modals & sheets
  backdrop: 'rgba(8, 5, 3, 0.78)',
  handle: '#473B33',
} as const;

/** Bottom scroll clearance so content never hides behind the floating tab bar. */
export const FLOATING_TAB_CLEARANCE = 98;
