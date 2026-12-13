import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { DARK_THEME } from '../theme/colors';
import { FONTS } from '../theme/typography';
import { hapticSelect } from '../utils/haptics';
import { AnimatedPop } from './Motion';

export type AppTab = 'pos' | 'inventory' | 'restock' | 'ledger' | 'settings';

export interface TabBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  lowStockCount: number;
  restockAlertCount: number;
}

const TABS: readonly {
  key: AppTab;
  label: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
}[] = [
  { key: 'pos', label: 'Sell', icon: 'storefront-outline' },
  { key: 'inventory', label: 'Stock', icon: 'cube-outline' },
  { key: 'restock', label: 'Restock', icon: 'package-up' },
  { key: 'ledger', label: 'Sales', icon: 'receipt-text-outline' },
  { key: 'settings', label: 'Settings', icon: 'cog-outline' },
];

function FloatingTabItem({
  tab,
  isActive,
  badgeCount,
  onPress,
}: {
  tab: (typeof TABS)[number];
  isActive: boolean;
  badgeCount: number;
  onPress: () => void;
}) {
  const [scaleAnim] = useState(() => new Animated.Value(1));
  const [pillAnim] = useState(() => new Animated.Value(isActive ? 1 : 0));

  useEffect(() => {
    Animated.parallel([
      Animated.timing(pillAnim, {
        toValue: isActive ? 1 : 0,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: isActive ? 1.05 : 1,
        damping: 14,
        stiffness: 230,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isActive, pillAnim, scaleAnim]);

  const tintColor = isActive ? DARK_THEME.accentBright : DARK_THEME.tabInactive;

  return (
    <Pressable
      style={styles.tabButton}
      onPress={() => {
        if (!isActive) {
          hapticSelect();
        }
        onPress();
      }}
      onPressIn={() => {
        Animated.spring(scaleAnim, {
          toValue: 0.92,
          damping: 16,
          stiffness: 320,
          useNativeDriver: true,
        }).start();
      }}
      onPressOut={() => {
        Animated.spring(scaleAnim, {
          toValue: isActive ? 1.05 : 1,
          damping: 14,
          stiffness: 230,
          useNativeDriver: true,
        }).start();
      }}
      accessibilityRole="tab"
      accessibilityState={{ selected: isActive }}
      accessibilityLabel={tab.label}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.activePillBg,
          {
            opacity: pillAnim,
            transform: [
              {
                scale: pillAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.82, 1],
                }),
              },
            ],
          },
        ]}
      />
      <Animated.View
        style={[styles.itemContent, { transform: [{ scale: scaleAnim }] }]}
      >
        <View style={styles.iconWrap}>
          <MaterialCommunityIcons
            name={tab.icon}
            size={21}
            color={tintColor}
          />
          {badgeCount > 0 ? (
            <AnimatedPop
              triggerKey={badgeCount}
              peakScale={1.25}
              style={[
                styles.badge,
                tab.key === 'restock'
                  ? styles.badgeRestock
                  : styles.badgeLowStock,
              ]}
            >
              <Text style={styles.badgeText}>
                {badgeCount > 99 ? '99+' : badgeCount}
              </Text>
            </AnimatedPop>
          ) : null}
        </View>
        <Text
          style={[styles.label, isActive && styles.labelActive]}
          numberOfLines={1}
        >
          {tab.label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

export function TabBar({
  activeTab,
  onSelectTab,
  lowStockCount,
  restockAlertCount,
}: TabBarProps) {
  return (
    <View style={styles.wrapper} pointerEvents="box-none">
      <View style={styles.floatingBar}>
        {TABS.map((tab) => {
          const isActive = tab.key === activeTab;
          const badgeCount =
            tab.key === 'inventory'
              ? lowStockCount
              : tab.key === 'restock'
                ? restockAlertCount
                : 0;

          return (
            <FloatingTabItem
              key={tab.key}
              tab={tab}
              isActive={isActive}
              badgeCount={badgeCount}
              onPress={() => onSelectTab(tab.key)}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: Platform.OS === 'ios' ? 20 : 14,
  },
  floatingBar: {
    flexDirection: 'row',
    backgroundColor: DARK_THEME.surface,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    paddingHorizontal: 6,
    paddingVertical: 6,
    gap: 2,
    elevation: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.48,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  tabButton: {
    flex: 1,
    minHeight: 54,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  activePillBg: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: DARK_THEME.accentTranslucent,
    borderRadius: 24,
  },
  itemContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 10,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.tabInactive,
    letterSpacing: 0.1,
  },
  labelActive: {
    color: DARK_THEME.accentBright,
    fontFamily: FONTS.bold,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -11,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: DARK_THEME.surface,
  },
  badgeLowStock: {
    backgroundColor: '#D97706',
  },
  badgeRestock: {
    backgroundColor: DARK_THEME.accentWarm,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontFamily: FONTS.extraBold,
  },
});
