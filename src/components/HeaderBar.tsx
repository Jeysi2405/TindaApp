import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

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
    backgroundColor: '#0F766E',
    minHeight: 66,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleBlock: {
    flex: 1,
    paddingRight: 8,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  subtitle: {
    color: '#CCFBF1',
    fontSize: 12,
    marginTop: 2,
  },
  badges: {
    alignItems: 'flex-end',
    gap: 4,
  },
  offlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    gap: 5,
  },
  greenDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#4ADE80',
  },
  offlineText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  outboxPill: {
    backgroundColor: 'rgba(15, 23, 42, 0.28)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  outboxText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '600',
  },
});
