import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export type AppTab = 'pos' | 'inventory' | 'restock' | 'ledger' | 'settings';

export interface TabBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  lowStockCount: number;
  restockAlertCount: number;
}

const TABS: readonly { key: AppTab; label: string }[] = [
  { key: 'pos', label: 'POS' },
  { key: 'inventory', label: 'Stock' },
  { key: 'restock', label: 'Restock' },
  { key: 'ledger', label: 'Ledger' },
  { key: 'settings', label: 'Settings' },
];

export function TabBar({
  activeTab,
  onSelectTab,
  lowStockCount,
  restockAlertCount,
}: TabBarProps) {
  return (
    <View style={styles.container}>
      {TABS.map((tab) => {
        const isActive = tab.key === activeTab;
        const badgeCount =
          tab.key === 'inventory'
            ? lowStockCount
            : tab.key === 'restock'
              ? restockAlertCount
              : 0;

        return (
          <Pressable
            key={tab.key}
            style={[styles.tabButton, isActive && styles.tabButtonActive]}
            onPress={() => onSelectTab(tab.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
          >
            <View style={styles.labelRow}>
              <Text
                style={[styles.label, isActive && styles.labelActive]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
              {badgeCount > 0 ? (
                <View
                  style={[
                    styles.badge,
                    tab.key === 'restock' && styles.badgeRestock,
                  ]}
                >
                  <Text style={styles.badgeText}>{badgeCount}</Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 4,
    paddingVertical: 6,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    backgroundColor: 'transparent',
  },
  tabButtonActive: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
  },
  labelActive: {
    color: '#0F766E',
  },
  badge: {
    backgroundColor: '#D97706',
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRestock: {
    backgroundColor: '#0F766E',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
});
