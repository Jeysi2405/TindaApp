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

const BAR_HEIGHT = 62;
const BAR_RADIUS = 31;
const INDICATOR_WIDTH = 52;
const INDICATOR_HEIGHT = 30;
const BOTTOM_SAFE_INSET = Platform.OS === 'ios' ? 24 : 18;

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
      pressOpacity.setValue(0.75);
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
          <Ionicons name={tab.icon} size={22} color={tintColor} />
          {badgeCount > 0 ? (
            <AnimatedPop
              triggerKey={badgeCount}
              peakScale={1.16}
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
 * Sleek native floating bottom navigation bar (62dp height, 31dp radius, 16dp side margin)
 * with Material 3 icon-only tonal indicator sliding at 60fps on the native thread and
 * clean auto-hide when the soft keyboard is visible.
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

  // Cleanly hide nav bar when soft keyboard opens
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

  // Smooth 150ms native sliding M3 icon-only tonal indicator
  useEffect(() => {
    if (barWidth <= 0) return;
    const tabWidth = barWidth / TABS.length;
    const targetX = activeIndex * tabWidth + (tabWidth - INDICATOR_WIDTH) / 2;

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
  }, [activeIndex, barWidth, indicatorOpacity, indicatorX, reducedMotion]);

  const handleBarLayout = (e: LayoutChangeEvent) => {
    const nextWidth = e.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - barWidth) > 0.5) {
      setBarWidth(nextWidth);
    }
  };

  const barTranslateY = barHideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 110],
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
      {/* Subtle layered bottom fade so scrolled content never peeks awkwardly below the pill */}
      <View pointerEvents="none" style={styles.fadeWrap}>
        <View style={[styles.fadeBand, styles.fadeBand1]} />
        <View style={[styles.fadeBand, styles.fadeBand2]} />
        <View style={[styles.fadeBand, styles.fadeBand3]} />
        <View style={[styles.fadeBand, styles.fadeBand4]} />
      </View>

      <View style={styles.wrapper} pointerEvents="box-none">
        <View style={styles.floatingBar} onLayout={handleBarLayout}>
          {/* Material 3 icon-only tonal active indicator (~10% opacity) */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeIndicator,
              {
                opacity: indicatorOpacity,
                transform: [{ translateX: indicatorX }],
              },
            ]}
          />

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
      height: BAR_HEIGHT + BOTTOM_SAFE_INSET + 20,
      justifyContent: 'flex-end',
    },
    fadeBand: {
      width: '100%',
      backgroundColor: theme.background,
    },
    fadeBand1: {
      height: 14,
      opacity: 0.25,
    },
    fadeBand2: {
      height: 16,
      opacity: 0.58,
    },
    fadeBand3: {
      height: 22,
      opacity: 0.86,
    },
    fadeBand4: {
      height: BOTTOM_SAFE_INSET + 32,
      opacity: 0.98,
    },
    wrapper: {
      paddingHorizontal: 16,
      paddingBottom: BOTTOM_SAFE_INSET,
    },
    floatingBar: {
      height: BAR_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.tabSurface,
      borderRadius: BAR_RADIUS,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.tabBorder,
      position: 'relative',
      elevation: theme.isDark ? 10 : 6,
      shadowColor: theme.isDark ? '#000000' : '#0F172A',
      shadowOpacity: theme.isDark ? 0.45 : 0.08,
      shadowRadius: theme.isDark ? 14 : 16,
      shadowOffset: { width: 0, height: 6 },
    },
    activeIndicator: {
      position: 'absolute',
      top: 7,
      left: 0,
      width: INDICATOR_WIDTH,
      height: INDICATOR_HEIGHT,
      borderRadius: INDICATOR_HEIGHT / 2,
      backgroundColor: theme.tabActiveIndicator,
    },
    tabButton: {
      flex: 1,
      height: BAR_HEIGHT,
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
      width: INDICATOR_WIDTH,
      height: INDICATOR_HEIGHT,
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
      top: 0,
      right: 6,
      minWidth: 15,
      height: 15,
      borderRadius: 7.5,
      paddingHorizontal: 3.5,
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
      fontSize: 8.5,
      fontFamily: FONTS.extraBold,
    },
    badgeTextDark: {
      color: '#0F172A',
    },
  });
}
