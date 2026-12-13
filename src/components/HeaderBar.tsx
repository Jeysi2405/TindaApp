import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { DARK_THEME } from '../theme/colors';

export interface HeaderBarProps {
  pendingOutboxCount: number;
  subtitle?: string;
  showBadges?: boolean;
}

export function HeaderBar({
  pendingOutboxCount,
  subtitle,
  showBadges = true,
}: HeaderBarProps) {
  return (
    <View style={styles.container}>
      <View style={styles.titleBlock}>
        <Text style={styles.title}>TindaApp</Text>
        <Text style={styles.subtitle}>
          {subtitle ?? 'Offline-First Sari-Sari POS'}
        </Text>
      </View>

      {showBadges ? (
        <View style={styles.badges}>
          <View style={styles.offlinePill}>
            <View style={styles.greenDot} />
            <Text style={styles.offlineText}>SQLite Local</Text>
          </View>
          <View style={styles.outboxPill}>
            <Text style={styles.outboxText}>Outbox: {pendingOutboxCount}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: DARK_THEME.surface,
    minHeight: 66,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: DARK_THEME.border,
  },
  titleBlock: {
    flex: 1,
    paddingRight: 8,
  },
  title: {
    color: DARK_THEME.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  subtitle: {
    color: DARK_THEME.accentBright,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  badges: {
    alignItems: 'flex-end',
    gap: 4,
  },
  offlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: DARK_THEME.okBg,
    borderWidth: 1,
    borderColor: DARK_THEME.okBorder,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    gap: 5,
  },
  greenDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: DARK_THEME.okText,
  },
  offlineText: {
    color: DARK_THEME.okText,
    fontSize: 11,
    fontWeight: '700',
  },
  outboxPill: {
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  outboxText: {
    color: DARK_THEME.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
});
