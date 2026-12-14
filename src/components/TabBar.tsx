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
}[] = [
  { key: 'pos', label: 'POS', icon: 'storefront-outline' },
  { key: 'inventory', label: 'Stock', icon: 'cube-outline' },
  { key: 'restock', label: 'Restock', icon: 'bag-add-outline' },
  { key: 'ledger', label: 'Sales', icon: 'receipt-outline' },
  { key: 'settings', label: 'Settings', icon: 'settings-outline' },
];

export const DOCK_HEIGHT = 60;
const DOCK_RADIUS = 30;
const DOCK_PADDING = 5;
const INDICATOR_HEIGHT = DOCK_HEIGHT - DOCK_PADDING * 2;
/** Raised comfortably above Android gesture bar / iOS home indicator for thumb reach. */
export const DOCK_BOTTOM_OFFSET = Platform.OS === 'ios' ? 30 : 32;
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

  const tintColor = isActive ? theme.tabActive : theme.tabInactive;

  const handlePressIn = () => {
    if (reducedMotion) {
      pressOpacity.setValue(0.76);
      return;
    }
    Animated.parallel([
      Animated.timing(pressScale, {
        toValue: 0.96,
        duration: 85,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(pressOpacity, {
        toValue: 0.8,
        duration: 85,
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
          <Ionicons name={tab.icon} size={21} color={tintColor} />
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
 * Raised modern floating dock (60dp height, 30dp pill radius, 20dp horizontal margin,
 * elevated above gesture bar) with a 150ms native sliding tonal pill indicator,
 * refined micro-pill badges, bottom edge fade, and automatic keyboard hide.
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

  const [barWidth, setBarWidth] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const [indicatorX] = useState(() => new Animated.Value(0));
  const [indicatorOpacity] = useState(() => new Animated.Value(0));
  const [barHideAnim] = useState(() => new Animated.Value(0));
  const hasMeasuredRef = useRef(false);

  const activeIndex = Math.max(
    0,
    TABS.findIndex((t) => t.key === activeTab)
  );

  const innerWidth = Math.max(0, barWidth - DOCK_PADDING * 2);
  const tabWidth = innerWidth > 0 ? innerWidth / TABS.length : 0;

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
      duration: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [activeIndex, indicatorOpacity, indicatorX, reducedMotion, tabWidth]);

  const handleBarLayout = (e: LayoutChangeEvent) => {
    const nextWidth = e.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - barWidth) > 0.5) {
      setBarWidth(nextWidth);
    }
  };

  const barTranslateY = barHideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 128],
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
      {/* Smooth layered fade below the raised floating dock */}
      <View pointerEvents="none" style={styles.fadeWrap}>
        <View style={[styles.fadeBand, styles.fadeBand1]} />
        <View style={[styles.fadeBand, styles.fadeBand2]} />
        <View style={[styles.fadeBand, styles.fadeBand3]} />
        <View style={[styles.fadeBand, styles.fadeBand4]} />
      </View>

      <View style={styles.wrapper} pointerEvents="box-none">
        <View style={styles.floatingBar} onLayout={handleBarLayout}>
          {/* Sleek sliding tonal pill behind the active tab */}
          {tabWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.activeIndicator,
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
    </Animated.View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    container: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
    },
    fadeWrap: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: DOCK_TOP_EDGE + 24,
      justifyContent: 'flex-end',
    },
    fadeBand: {
      width: '100%',
      backgroundColor: theme.background,
    },
    fadeBand1: {
      height: 16,
      opacity: 0.22,
    },
    fadeBand2: {
      height: 18,
      opacity: 0.56,
    },
    fadeBand3: {
      height: 24,
      opacity: 0.88,
    },
    fadeBand4: {
      height: DOCK_BOTTOM_OFFSET + 32,
      opacity: 0.99,
    },
    wrapper: {
      paddingHorizontal: 20,
      paddingBottom: DOCK_BOTTOM_OFFSET,
    },
    floatingBar: {
      height: DOCK_HEIGHT,
      paddingHorizontal: DOCK_PADDING,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.tabSurface,
      borderRadius: DOCK_RADIUS,
      borderWidth: 1,
      borderColor: theme.tabBorder,
      position: 'relative',
      elevation: theme.isDark ? 14 : 8,
      shadowColor: theme.isDark ? '#000000' : '#0F172A',
      shadowOpacity: theme.isDark ? 0.55 : 0.1,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
    },
    activeIndicator: {
      position: 'absolute',
      top: DOCK_PADDING - 1,
      left: DOCK_PADDING - 1,
      height: INDICATOR_HEIGHT,
      borderRadius: INDICATOR_HEIGHT / 2,
      backgroundColor: theme.tabActiveIndicator,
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
      gap: 2.5,
    },
    iconSlot: {
      width: 32,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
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
      top: -2,
      right: -2,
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
