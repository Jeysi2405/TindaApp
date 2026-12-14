import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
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
const DOCK_PADDING = 5;
const DOCK_RADIUS = DOCK_HEIGHT / 2;
const INNER_PILL_HEIGHT = DOCK_HEIGHT - DOCK_PADDING * 2 - 2; // accounts for 1px outer border top+bottom
const INNER_PILL_RADIUS = INNER_PILL_HEIGHT / 2;
const SYSTEM_GESTURE_BAR_INSET = Platform.OS === 'ios' ? 24 : 24;
/** Raised cleanly above the system gesture bar (~24dp inset + 11dp open space) so it floats low without touching the edge. */
export const DOCK_BOTTOM_OFFSET = SYSTEM_GESTURE_BAR_INSET + 11;
/** Top edge of the floating dock from the bottom of the viewport. */
export const DOCK_TOP_EDGE = DOCK_BOTTOM_OFFSET + DOCK_HEIGHT;

const TabItem = React.memo(function TabItem({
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

  const foregroundColor = isActive ? '#FFFFFF' : theme.tabInactive;

  const handlePressIn = () => {
    if (reducedMotion) {
      pressOpacity.setValue(0.8);
      return;
    }
    Animated.parallel([
      Animated.timing(pressScale, {
        toValue: 0.95,
        duration: 80,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(pressOpacity, {
        toValue: 0.82,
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
          <Ionicons
            name={isActive ? tab.activeIcon : tab.icon}
            size={20}
            color={foregroundColor}
          />
          {badgeCount > 0 ? (
            <AnimatedPop
              triggerKey={badgeCount}
              peakScale={1.15}
              style={[
                styles.badge,
                {
                  borderColor: isActive ? theme.tabActive : theme.tabSurface,
                },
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
            { color: foregroundColor },
            isActive && styles.labelActive,
          ]}
          numberOfLines={1}
        >
          {tab.label}
        </Text>
      </Animated.View>
    </Pressable>
  );
});

/**
 * Floating segmented-capsule navigation bar (68dp height, 34dp pill radius,
 * 14dp horizontal margin, 100% transparent pass-through backdrop, raised above
 * the system gesture bar) with a smooth 60fps sliding solid emerald active
 * capsule wrapping both icon + label in crisp white.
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

  const [trackWidth, setTrackWidth] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const [indicatorX] = useState(() => new Animated.Value(0));
  const [indicatorOpacity] = useState(() => new Animated.Value(0));
  const [barHideAnim] = useState(() => new Animated.Value(0));
  const hasMeasuredRef = useRef(false);

  const activeIndex = Math.max(
    0,
    TABS.findIndex((t) => t.key === activeTab)
  );
  const tabWidth = trackWidth > 0 ? trackWidth / TABS.length : 0;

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

  useEffect(() => {
    if (tabWidth <= 0) return;
    const targetX = activeIndex * tabWidth;

    if (!hasMeasuredRef.current || reducedMotion) {
      hasMeasuredRef.current = true;
      indicatorX.setValue(targetX);
      indicatorOpacity.setValue(1);
      return;
    }

    Animated.timing(indicatorX, {
      toValue: targetX,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [activeIndex, indicatorOpacity, indicatorX, reducedMotion, tabWidth]);

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    const nextWidth = e.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - trackWidth) > 0.5) {
      setTrackWidth(nextWidth);
    }
  };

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
          <View style={styles.track} onLayout={handleTrackLayout}>
            {tabWidth > 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.activeCapsule,
                  {
                    width: tabWidth,
                    opacity: indicatorOpacity,
                    transform: [{ translateX: indicatorX }],
                  },
                ]}
              />
            ) : null}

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
      paddingHorizontal: 14,
      backgroundColor: 'transparent',
    },
    floatingBar: {
      height: DOCK_HEIGHT,
      padding: DOCK_PADDING,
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
    track: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      position: 'relative',
    },
    activeCapsule: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      borderRadius: INNER_PILL_RADIUS,
      backgroundColor: theme.tabActive,
    },
    tabButton: {
      flex: 1,
      height: '100%',
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    itemContent: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
    },
    iconSlot: {
      width: 30,
      height: 22,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
    },
    label: {
      fontSize: 10.5,
      lineHeight: 12.5,
      fontFamily: FONTS.medium,
      letterSpacing: 0,
    },
    labelActive: {
      fontFamily: FONTS.bold,
    },
    badge: {
      position: 'absolute',
      top: -3,
      right: -3,
      minWidth: 14,
      height: 14,
      borderRadius: 7,
      paddingHorizontal: 3,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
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
