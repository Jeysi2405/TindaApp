import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { DARK_THEME } from '../theme/colors';
import { FONTS } from '../theme/typography';

const LOGO_MARK = require('../../assets/logo-mark.png');

export interface HeaderBarProps {
  sectionTitle?: string;
}

export function HeaderBar({ sectionTitle }: HeaderBarProps) {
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

      {sectionTitle ? (
        <View style={styles.sectionPill}>
          <Text style={styles.sectionText}>{sectionTitle}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: DARK_THEME.surface,
    minHeight: 58,
    paddingHorizontal: 16,
    paddingVertical: 10,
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
  },
  logo: {
    width: 30,
    height: 30,
    borderRadius: 8,
  },
  title: {
    color: DARK_THEME.textPrimary,
    fontSize: 18,
    fontFamily: FONTS.extraBold,
    letterSpacing: -0.2,
  },
  sectionPill: {
    backgroundColor: DARK_THEME.accentTranslucent,
    borderWidth: 1,
    borderColor: DARK_THEME.accentBorder,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 999,
  },
  sectionText: {
    color: DARK_THEME.accentBright,
    fontSize: 11,
    fontFamily: FONTS.bold,
    letterSpacing: 0.2,
  },
});
