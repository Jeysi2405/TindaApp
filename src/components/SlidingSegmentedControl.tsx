import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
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
import { useReducedMotion } from './Motion';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export interface SegmentedOption<T extends string> {
  key: T;
  label: string;
  icon?: IconName;
}

export interface SlidingSegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  selectedKey: T;
  onSelect: (key: T) => void;
  /** 'screen' sits on canvas surfaces; 'sheet' sits cleanly inside BottomSheet surfaces. */
  variant?: 'screen' | 'sheet';
  /** 'neutral' uses elevated surface thumb; 'accent' uses solid emerald active thumb. */
  accentThumb?: boolean;
}

const TRACK_PADDING = 3;

/**
 * Native 60fps sliding segmented control (`translateX` on native thread, 160ms cubic ease-out).
 * Respects OS Reduce Motion and triggers crisp selection haptics.
 */
export function SlidingSegmentedControl<T extends string>({
  options,
  selectedKey,
  onSelect,
  variant = 'screen',
  accentThumb = false,
}: SlidingSegmentedControlProps<T>) {
  const { theme } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const styles = useMemo(
    () => createStyles(theme, variant, accentThumb),
    [accentThumb, theme, variant]
  );

  const [trackWidth, setTrackWidth] = useState(0);
  const [thumbX] = useState(() => new Animated.Value(0));
  const [thumbOpacity] = useState(() => new Animated.Value(0));
  const initializedRef = useRef(false);

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.key === selectedKey)
  );
  const innerWidth = Math.max(0, trackWidth - TRACK_PADDING * 2);
  const segmentWidth = options.length > 0 ? innerWidth / options.length : 0;

  useEffect(() => {
    if (segmentWidth <= 0) return;
    const targetX = selectedIndex * segmentWidth;

    if (!initializedRef.current || reducedMotion) {
      initializedRef.current = true;
      thumbX.setValue(targetX);
      thumbOpacity.setValue(1);
      return;
    }

    Animated.timing(thumbX, {
      toValue: targetX,
      duration: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [reducedMotion, segmentWidth, selectedIndex, thumbOpacity, thumbX]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - trackWidth) > 0.5) {
      setTrackWidth(w);
    }
  };

  return (
    <View style={styles.track} onLayout={handleLayout}>
      {segmentWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              width: segmentWidth,
              opacity: thumbOpacity,
              transform: [{ translateX: thumbX }],
            },
          ]}
        />
      ) : null}

      {options.map((option) => {
        const active = option.key === selectedKey;
        const activeColor = accentThumb ? '#FFFFFF' : theme.textPrimary;
        const inactiveColor = theme.textSecondary;

        return (
          <Pressable
            key={option.key}
            style={styles.segment}
            onPress={() => {
              if (!active) {
                hapticSelect();
                onSelect(option.key);
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={option.label}
          >
            {option.icon ? (
              <MaterialCommunityIcons
                name={option.icon}
                size={17}
                color={active ? activeColor : inactiveColor}
              />
            ) : null}
            <Text
              style={[
                styles.label,
                { color: active ? activeColor : inactiveColor },
                active && styles.labelActive,
              ]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function createStyles(
  theme: ThemeColors,
  variant: 'screen' | 'sheet',
  accentThumb: boolean
) {
  const trackBg =
    variant === 'sheet'
      ? theme.sheetInputBg
      : theme.isDark
        ? theme.surface
        : theme.surfaceSubtle;

  const thumbBg = accentThumb
    ? theme.sheetAccent
    : variant === 'sheet'
      ? theme.sheetSurface
      : theme.isDark
        ? theme.surfaceElevated
        : '#FFFFFF';

  return StyleSheet.create({
    track: {
      flexDirection: 'row',
      backgroundColor: trackBg,
      borderRadius: 12,
      borderWidth: variant === 'screen' ? StyleSheet.hairlineWidth : 0,
      borderColor: theme.border,
      padding: TRACK_PADDING,
      position: 'relative',
    },
    thumb: {
      position: 'absolute',
      top: TRACK_PADDING,
      bottom: TRACK_PADDING,
      left: TRACK_PADDING,
      borderRadius: 9,
      backgroundColor: thumbBg,
      elevation: !theme.isDark && !accentThumb ? 1 : 0,
      shadowColor: '#0F172A',
      shadowOpacity: !theme.isDark && !accentThumb ? 0.06 : 0,
      shadowRadius: 3,
      shadowOffset: { width: 0, height: 1 },
    },
    segment: {
      flex: 1,
      minHeight: 40,
      borderRadius: 9,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 8,
    },
    label: {
      fontSize: 13,
      fontFamily: FONTS.medium,
    },
    labelActive: {
      fontFamily: FONTS.bold,
    },
  });
}
