/**
 * TindaMind-aligned Dark Design System for TindaApp.
 * Deep navy-slate surfaces, emerald green primary CTAs & active nav,
 * warm amber-orange AI/ML accents, and rose-crimson urgent restock alerts.
 */
export const DARK_THEME = {
  // Core surfaces (deep navy-slate & slate charcoal)
  background: '#0F172A',
  surfaceSubtle: '#121A26',
  surface: '#16202E',
  surfaceElevated: '#1E293B',
  border: '#293548',
  borderStrong: '#334155',

  // Primary Accent (Emerald Green — active nav pill, primary CTAs, positive status)
  accent: '#10B981',
  accentDeep: '#059669',
  accentBright: '#34D399',
  accentWarm: '#E11D48',
  accentTranslucent: 'rgba(16, 185, 129, 0.16)',
  accentBorder: 'rgba(16, 185, 129, 0.42)',

  // Brand / AI Accent (Warm Amber-Orange — ML/AI badges & highlights)
  brandAmber: '#F59E0B',
  brandOrange: '#FB923C',
  mlBg: 'rgba(245, 158, 11, 0.16)',
  mlBorder: 'rgba(251, 146, 60, 0.42)',
  mlText: '#FB923C',

  // Text
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  textOnAccent: '#FFFFFF',

  // Tab bar
  tabSurface: '#16202E',
  tabInactive: '#94A3B8',

  // Semantic status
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

  // Modals & sheets
  backdrop: 'rgba(8, 13, 24, 0.80)',
  handle: '#334155',
} as const;

/** Bottom scroll clearance so content never hides behind the floating tab bar. */
export const FLOATING_TAB_CLEARANCE = 98;
