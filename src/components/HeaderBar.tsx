import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { DARK_THEME } from '../theme/colors';
import { FONTS } from '../theme/typography';

const LOGO_MARK = require('../../assets/logo-mark.png');

export interface HeaderBarProps {
  /** Optional subtle context badge or section label shown next to the brand or actions. */
  sectionTitle?: string;
  /** Quick status & action icons on the right side of the top bar. */
  rightAction?: React.ReactNode;
}

/**
 * TindaMind-style top app bar with storefront emblem, two-tone wordmark
 * ("Tinda" white + "App" emerald), and right-aligned quick status/action icons.
 */
export function HeaderBar({ sectionTitle, rightAction }: HeaderBarProps) {
  return (
    <View style={styles.container}>
      <View style={styles.brandRow}>
        <Image
          source={LOGO_MARK}
          style={styles.logo}
          resizeMode="contain"
          accessibilityLabel="TindaApp storefront logo"
        />
        <View style={styles.wordmarkBlock}>
          <Text style={styles.wordmark} accessibilityRole="header">
            <Text style={styles.wordmarkPrimary}>Tinda</Text>
            <Text style={styles.wordmarkAccent}>App</Text>
          </Text>
          {sectionTitle ? (
            <Text style={styles.sectionSub} numberOfLines={1}>
              {sectionTitle}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.rightRow}>{rightAction ?? null}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: DARK_THEME.surfaceSubtle,
    minHeight: 56,
    paddingLeft: 16,
    paddingRight: 12,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: DARK_THEME.border,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  logo: {
    width: 30,
    height: 30,
    borderRadius: 8,
  },
  wordmarkBlock: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  wordmark: {
    fontSize: 18,
    fontFamily: FONTS.extraBold,
    letterSpacing: -0.3,
  },
  wordmarkPrimary: {
    color: DARK_THEME.textPrimary,
  },
  wordmarkAccent: {
    color: DARK_THEME.accent,
  },
  sectionSub: {
    color: DARK_THEME.textMuted,
    fontSize: 12,
    fontFamily: FONTS.medium,
  },
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
