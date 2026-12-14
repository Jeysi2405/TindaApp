import React, { useMemo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';

const LOGO_MARK = require('../../assets/logo-mark.png');

export interface HeaderBarProps {
  /** Primary screen title (e.g., "Point of Sale") shown alongside the storefront emblem. */
  screenTitle?: string;
  /** Optional subtle context label shown next to the two-tone TindaApp wordmark. */
  sectionTitle?: string;
  /** Quick status & action icons on the right side of the top bar. */
  rightAction?: React.ReactNode;
}

export function HeaderBar({
  screenTitle,
  sectionTitle,
  rightAction,
}: HeaderBarProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View style={styles.container}>
      <View style={styles.brandRow}>
        <Image
          source={LOGO_MARK}
          style={styles.logo}
          resizeMode="contain"
          accessibilityLabel="TindaApp storefront logo"
        />
        {screenTitle ? (
          <Text
            style={styles.screenTitle}
            numberOfLines={1}
            accessibilityRole="header"
          >
            {screenTitle}
          </Text>
        ) : (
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
        )}
      </View>

      <View style={styles.rightRow}>{rightAction ?? null}</View>
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    container: {
      backgroundColor: theme.isDark ? theme.surfaceSubtle : theme.surface,
      minHeight: 56,
      paddingLeft: 16,
      paddingRight: 12,
      paddingVertical: 6,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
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
    screenTitle: {
      fontSize: 17.5,
      fontFamily: FONTS.extraBold,
      color: theme.textPrimary,
      letterSpacing: -0.3,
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
      color: theme.textPrimary,
    },
    wordmarkAccent: {
      color: theme.accent,
    },
    sectionSub: {
      color: theme.textMuted,
      fontSize: 12,
      fontFamily: FONTS.medium,
    },
    rightRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
  });
}
