import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';

export interface HeaderBarProps {
  /** Clean left-aligned screen title (POS, Stock, Restock, Sales, Settings). */
  title: string;
  /** Relevant right-side icon actions for this tab only. */
  rightAction?: React.ReactNode;
}

export function HeaderBar({ title, rightAction }: HeaderBarProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View style={styles.container}>
      <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
      {rightAction ? <View style={styles.rightRow}>{rightAction}</View> : null}
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    container: {
      backgroundColor: theme.background,
      minHeight: 54,
      paddingLeft: 16,
      paddingRight: 12,
      paddingVertical: 6,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.border,
    },
    title: {
      fontSize: 21,
      fontFamily: FONTS.extraBold,
      color: theme.textPrimary,
      letterSpacing: -0.4,
      flexShrink: 1,
    },
    rightRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
  });
}
