import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  LayoutAnimation,
  Platform,
  Pressable,
  UIManager,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { formatPeso } from '../services/id';
import { hapticMedium, hapticSelect, hapticTap } from '../utils/haptics';

export type HapticKind = 'tap' | 'medium' | 'select' | 'none';

// Enable LayoutAnimation on older Android architectures if available
if (
  Platform.OS === 'android' &&
  typeof UIManager.setLayoutAnimationEnabledExperimental === 'function'
) {
  try {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  } catch {
    // No-op on Fabric/New Architecture where LayoutAnimation is built-in
  }
}

let cachedReduceMotion = false;

/**
 * Subscribes to the OS Reduce Motion accessibility preference.
 * Components use this to snap animations cleanly when Reduce Motion is enabled.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(cachedReduceMotion);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        cachedReduceMotion = Boolean(enabled);
        if (active) setReduced(cachedReduceMotion);
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        cachedReduceMotion = Boolean(enabled);
        if (active) setReduced(cachedReduceMotion);
      }
    );

    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  return reduced;
}

/**
 * Subtle native layout animation for list additions, removals, and filters.
 * Automatically skipped when OS Reduce Motion is enabled.
 */
export function triggerLayoutAnimation(duration = 175): void {
  if (cachedReduceMotion) return;
  try {
    LayoutAnimation.configureNext({
      duration,
      create: {
        type: LayoutAnimation.Types.easeInEaseOut,
        property: LayoutAnimation.Properties.opacity,
      },
      update: {
        type: LayoutAnimation.Types.easeInEaseOut,
      },
      delete: {
        type: LayoutAnimation.Types.easeInEaseOut,
        property: LayoutAnimation.Properties.opacity,
      },
    });
  } catch {
    // Ignore on platforms where LayoutAnimation is unavailable
  }
}

export interface ScalePressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  scaleTo?: number;
  pressOpacity?: number;
  haptic?: HapticKind;
  children?: React.ReactNode;
}

/**
 * Tactile native-thread Pressable with crisp scale (0.96–0.98) + opacity press response.
 */
export function ScalePressable({
  style,
  contentStyle,
  scaleTo = 0.97,
  pressOpacity = 0.84,
  haptic = 'tap',
  disabled,
  onPress,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: ScalePressableProps) {
  const reducedMotion = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const [opacity] = useState(() => new Animated.Value(1));

  const handlePressIn = (e: GestureResponderEvent) => {
    if (!disabled) {
      if (reducedMotion) {
        opacity.setValue(pressOpacity);
      } else {
        Animated.parallel([
          Animated.timing(scale, {
            toValue: scaleTo,
            duration: 55,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: pressOpacity,
            duration: 55,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]).start();
      }
    }
    onPressIn?.(e);
  };

  const handlePressOut = (e: GestureResponderEvent) => {
    if (reducedMotion) {
      opacity.setValue(1);
    } else {
      Animated.parallel([
        Animated.spring(scale, {
          toValue: 1,
          damping: 20,
          stiffness: 360,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 110,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();
    }
    onPressOut?.(e);
  };

  const handlePress = (e: GestureResponderEvent) => {
    if (!disabled) {
      if (haptic === 'tap') hapticTap();
      else if (haptic === 'medium') hapticMedium();
      else if (haptic === 'select') hapticSelect();
    }
    onPress?.(e);
  };

  return (
    <Animated.View style={[{ opacity, transform: [{ scale }] }, style]}>
      <Pressable
        disabled={disabled}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={handlePress}
        style={contentStyle}
        {...rest}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

/**
 * Snappy fade + micro-translate entrance for tab switches, banners, and lists.
 */
export function FadeSlideIn({
  children,
  style,
  offsetY = 6,
  startOpacity = 0,
  duration = 180,
  delay = 0,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  offsetY?: number;
  startOpacity?: number;
  duration?: number;
  delay?: number;
}) {
  const reducedMotion = useReducedMotion();
  const [opacity] = useState(
    () => new Animated.Value(reducedMotion ? 1 : startOpacity)
  );
  const [translateY] = useState(
    () => new Animated.Value(reducedMotion ? 0 : offsetY)
  );

  useEffect(() => {
    if (reducedMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [delay, duration, opacity, reducedMotion, translateY]);

  return (
    <Animated.View
      style={[{ opacity, transform: [{ translateY }] }, style]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Crisp subtle scale pulse whenever `triggerKey` changes (cart count, stock count, PIN dot).
 */
export function AnimatedPop({
  triggerKey,
  peakScale = 1.12,
  style,
  children,
}: {
  triggerKey: string | number | boolean;
  peakScale?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (reducedMotion) return;
    scale.setValue(peakScale);
    Animated.spring(scale, {
      toValue: 1,
      damping: 15,
      stiffness: 320,
      useNativeDriver: true,
    }).start();
  }, [peakScale, reducedMotion, scale, triggerKey]);

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      {children}
    </Animated.View>
  );
}

/**
 * Smooth 180ms numeric currency transition (e.g. Total Due, Change Due, Pay ₱XX.XX).
 * Respects Reduce Motion by snapping immediately.
 */
export function AnimatedCurrency({
  value,
  prefix = '',
  style,
  duration = 170,
  numberOfLines,
  adjustsFontSizeToFit,
}: {
  value: number;
  prefix?: string;
  style?: StyleProp<TextStyle>;
  duration?: number;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const [animatedValue, setAnimatedValue] = useState<number | null>(null);
  const fromRef = useRef(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const from = fromRef.current;
    const to = value;
    if (reducedMotion || Math.abs(to - from) < 0.005) {
      fromRef.current = to;
      return;
    }

    const startTime = Date.now();
    const step = () => {
      const elapsed = Date.now() - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = from + (to - from) * eased;
      fromRef.current = next;
      if (t < 1) {
        setAnimatedValue(next);
        rafRef.current = requestAnimationFrame(step);
      } else {
        fromRef.current = to;
        setAnimatedValue(null);
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [duration, reducedMotion, value]);

  const shown = reducedMotion || animatedValue === null ? value : animatedValue;

  return (
    <Animated.Text
      style={style}
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={adjustsFontSizeToFit}
    >
      {prefix}
      {formatPeso(shown)}
    </Animated.Text>
  );
}

/**
 * Crisp native checkmark reveal when payment completes on Official Receipt.
 */
export function AnimatedCheckmark({
  size = 24,
  color,
}: {
  size?: number;
  color: string;
}) {
  const reducedMotion = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(reducedMotion ? 1 : 0.4));
  const [opacity] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));

  useEffect(() => {
    if (reducedMotion) {
      scale.setValue(1);
      opacity.setValue(1);
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 160,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 14,
        stiffness: 280,
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, reducedMotion, scale]);

  return (
    <Animated.View style={{ opacity, transform: [{ scale }] }}>
      <MaterialCommunityIcons
        name="check-circle-outline"
        size={size}
        color={color}
      />
    </Animated.View>
  );
}

/**
 * Horizontal shake animation triggered when `shakeKey` increments (wrong PIN / form error).
 */
export function ShakeView({
  shakeKey,
  style,
  children,
}: {
  shakeKey: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const [translateX] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (shakeKey <= 0 || reducedMotion) return;
    translateX.setValue(0);
    Animated.sequence([
      Animated.timing(translateX, {
        toValue: -9,
        duration: 42,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: 9,
        duration: 42,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: -6,
        duration: 42,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: 6,
        duration: 42,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: 0,
        duration: 42,
        useNativeDriver: true,
      }),
    ]).start();
  }, [reducedMotion, shakeKey, translateX]);

  return (
    <Animated.View style={[{ transform: [{ translateX }] }, style]}>
      {children}
    </Animated.View>
  );
}
