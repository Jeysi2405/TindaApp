import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { hapticSelect } from '../utils/haptics';
import { AnimatedPop, useReducedMotion } from './Motion';

export type AppTab = 'pos' | 'inventory' | 'restock' | 'ledger' | 'settings';

export interface TabBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  lowStockCount: number;
  restockAlertCount: number;
}

type IonIconName = React.ComponentProps<typeof Ionicons>['name'];

const TABS: readonly {
  key: AppTab;
  label: string;
  icon: IonIconName;
  activeIcon: IonIconName;
}[] = [
  {
    key: 'pos',
    label: 'POS',
    icon: 'storefront-outline',
    activeIcon: 'storefront',
  },
  {
    key: 'inventory',
    label: 'Stock',
    icon: 'cube-outline',
    activeIcon: 'cube',
  },
  {
    key: 'restock',
    label: 'Restock',
    icon: 'bag-add-outline',
    activeIcon: 'bag-add',
  },
  {
    key: 'ledger',
    label: 'Sales',
    icon: 'receipt-outline',
    activeIcon: 'receipt',
  },
  {
    key: 'settings',
    label: 'Settings',
    icon: 'settings-outline',
    activeIcon: 'settings',
  },
];

export const DOCK_HEIGHT = 66;
const DOCK_RADIUS = 33;
const SYSTEM_GESTURE_BAR_INSET = Platform.OS === 'ios' ? 24 : 24;
/** Raised cleanly above the system gesture bar (~24dp inset + 26dp air) so open content passes underneath. */
export const DOCK_BOTTOM_OFFSET = SYSTEM_GESTURE_BAR_INSET + 26;
/** Top edge of the floating dock from the bottom of the viewport. */
export const DOCK_TOP_EDGE = DOCK_BOTTOM_OFFSET + DOCK_HEIGHT;

function TabItem({
  tab,
  isActive,
  badgeCount,
  theme,
  styles,
  reducedMotion,
  onPress,
}: {
  tab: (typeof TABS)[number];
  isActive: boolean;
  badgeCount: number;
  theme: ThemeColors;
  styles: ReturnType<typeof createStyles>;
  reducedMotion: boolean;
  onPress: () => void;
}) {
  const [pressScale] = useState(() => new Animated.Value(1));
  const [pressOpacity] = useState(() => new Animated.Value(1));
  const [pillAnim] = useState(() => new Animated.Value(isActive ? 1 : 0));

  const tintColor = isActive ? theme.tabActive : theme.tabInactive;

  useEffect(() => {
    const target = isActive ? 1 : 0;
    if (reducedMotion) {
      pillAnim.setValue(target);
      return;
    }
    Animated.timing(pillAnim, {
      toValue: target,
      duration: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [isActive, pillAnim, reducedMotion]);

  const handlePressIn = () => {
    if (reducedMotion) {
      pressOpacity.setValue(0.76);
      return;
    }
    Animated.parallel([
      Animated.timing(pressScale, {
        toValue: 0.94,
        duration: 80,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(pressOpacity, {
        toValue: 0.78,
        duration: 80,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  };

  const handlePressOut = () => {
    if (reducedMotion) {
      pressOpacity.setValue(1);
      return;
    }
    Animated.parallel([
      Animated.timing(pressScale, {
        toValue: 1,
        duration: 130,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(pressOpacity, {
        toValue: 1,
        duration: 130,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  };

  const pillScaleX = pillAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.65, 1],
  });

  return (
    <Pressable
      style={styles.tabButton}
      onPress={() => {
        if (!isActive) {
          hapticSelect();
        }
        onPress();
      }}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="tab"
      accessibilityState={{ selected: isActive }}
      accessibilityLabel={tab.label}
    >
      <Animated.View
        style={[
          styles.itemContent,
          { opacity: pressOpacity, transform: [{ scale: pressScale }] },
        ]}
      >
        <View style={styles.iconSlot}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.iconActivePill,
              {
                opacity: pillAnim,
                transform: [{ scaleX: pillScaleX }],
              },
            ]}
          />
          <Ionicons
            name={isActive ? tab.activeIcon : tab.icon}
            size={21}
            color={tintColor}
          />
          {badgeCount > 0 ? (
            <AnimatedPop
              triggerKey={badgeCount}
              peakScale={1.15}
              style={[
                styles.badge,
                tab.key === 'restock'
                  ? styles.badgeRestock
                  : styles.badgeLowStock,
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  tab.key === 'inventory' && styles.badgeTextDark,
                ]}
              >
                {badgeCount > 99 ? '99+' : badgeCount}
              </Text>
            </AnimatedPop>
          ) : null}
        </View>

        <Text
          style={[
            styles.label,
            { color: tintColor },
            isActive && styles.labelActive,
          ]}
          numberOfLines={1}
        >
          {tab.label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/**
 * Truly floating modern pill dock (66dp height, 33dp radius, 20dp horizontal margin,
 * raised above the system gesture bar with 100% transparent pass-through backdrop,
 * compact Material-3 light icon pill for the active tab, tidy count badges, and
 * automatic keyboard hide).
 */
export function TabBar({
  activeTab,
  onSelectTab,
  lowStockCount,
  restockAlertCount,
}: TabBarProps) {
  const { theme } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [barHideAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () => {
      setKeyboardVisible(true);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardVisible(false);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    const target = keyboardVisible ? 1 : 0;
    if (reducedMotion) {
      barHideAnim.setValue(target);
      return;
    }
    Animated.timing(barHideAnim, {
      toValue: target,
      duration: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [barHideAnim, keyboardVisible, reducedMotion]);

  const barTranslateY = barHideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, DOCK_TOP_EDGE + 32],
  });
  const barOpacity = barHideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0],
  });

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: barOpacity,
          transform: [{ translateY: barTranslateY }],
        },
      ]}
      pointerEvents={keyboardVisible ? 'none' : 'box-none'}
    >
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
              <TabItem
                key={tab.key}
                tab={tab}
                isActive={isActive}
                badgeCount={badgeCount}
                theme={theme}
                styles={styles}
                reducedMotion={reducedMotion}
                onPress={() => onSelectTab(tab.key)}
              />
            );
          })}
        </View>
      </View>
    </Animated.View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    container: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: DOCK_BOTTOM_OFFSET,
      backgroundColor: 'transparent',
    },
    wrapper: {
      paddingHorizontal: 20,
      backgroundColor: 'transparent',
    },
    floatingBar: {
      height: DOCK_HEIGHT,
      paddingHorizontal: 6,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.tabSurface,
      borderRadius: DOCK_RADIUS,
      borderWidth: 1,
      borderColor: theme.tabBorder,
      ...(theme.isDark
        ? {
            elevation: 0,
            shadowOpacity: 0,
          }
        : {
            elevation: 4,
            shadowColor: '#0F172A',
            shadowOpacity: 0.08,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 6 },
          }),
    },
    tabButton: {
      flex: 1,
      height: DOCK_HEIGHT,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    itemContent: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    iconSlot: {
      width: 48,
      height: 30,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
    },
    iconActivePill: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      borderRadius: 15,
      backgroundColor: theme.tabActiveIndicator,
    },
    label: {
      fontSize: 11,
      lineHeight: 13,
      fontFamily: FONTS.medium,
      letterSpacing: 0,
    },
    labelActive: {
      fontFamily: FONTS.semiBold,
    },
    badge: {
      position: 'absolute',
      top: 0,
      right: 5,
      minWidth: 14,
      height: 14,
      borderRadius: 7,
      paddingHorizontal: 3,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: theme.tabSurface,
    },
    badgeLowStock: {
      backgroundColor: '#F59E0B',
    },
    badgeRestock: {
      backgroundColor: theme.dangerSolid,
    },
    badgeText: {
      color: '#FFFFFF',
      fontSize: 8,
      fontFamily: FONTS.extraBold,
      lineHeight: 10,
    },
    badgeTextDark: {
      color: '#0F172A',
    },
  });
}
