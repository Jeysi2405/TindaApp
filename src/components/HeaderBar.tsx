import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { DARK_THEME } from '../theme/colors';
import { FONTS } from '../theme/typography';

const LOGO_MARK = require('../../assets/logo-mark.png');

export interface HeaderBarProps {
  sectionTitle?: string;
  /** When true, renders a clean native left-aligned screen title without brand chrome or pills. */
  nativeTitleOnly?: boolean;
  /** Optional right-aligned header action (e.g. a 48dp icon button). */
  rightAction?: React.ReactNode;
}

export function HeaderBar({
  sectionTitle,
  nativeTitleOnly = false,
  rightAction,
}: HeaderBarProps) {
  if (nativeTitleOnly && sectionTitle) {
    return (
      <View style={styles.nativeContainer}>
        <Text style={styles.nativeTitle}>{sectionTitle}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.brandRow}>
        <Image
          source={LOGO_MARK}
          style={styles.logo}
          resizeMode="contain"
          accessibilityLabel="TindaApp logo"
        />
        <Text style={styles.title}>TindaApp</Text>
      </View>

      {rightAction ? (
        rightAction
      ) : sectionTitle ? (
        <Text style={styles.sectionLabel}>{sectionTitle}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  nativeContainer: {
    backgroundColor: DARK_THEME.background,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    justifyContent: 'center',
  },
  nativeTitle: {
    color: DARK_THEME.textPrimary,
    fontSize: 24,
    fontFamily: FONTS.bold,
    letterSpacing: -0.3,
  },
  container: {
    backgroundColor: DARK_THEME.surface,
    minHeight: 56,
    paddingLeft: 16,
    paddingRight: 10,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DARK_THEME.border,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logo: {
    width: 28,
    height: 28,
    borderRadius: 7,
  },
  title: {
    color: DARK_THEME.textPrimary,
    fontSize: 18,
    fontFamily: FONTS.extraBold,
    letterSpacing: -0.2,
  },
  sectionLabel: {
    color: DARK_THEME.textSecondary,
    fontSize: 13,
    fontFamily: FONTS.semiBold,
    paddingRight: 6,
  },
});
