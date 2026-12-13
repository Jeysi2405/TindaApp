import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { hapticMedium, hapticSelect, hapticTap } from '../utils/haptics';

export type HapticKind = 'tap' | 'medium' | 'select' | 'none';

export interface ScalePressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: HapticKind;
  children?: React.ReactNode;
}

/**
 * Tactile spring-animated Pressable running at 60fps on the native UI thread.
 */
export function ScalePressable({
  style,
  contentStyle,
  scaleTo = 0.96,
  haptic = 'tap',
  disabled,
  onPress,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: ScalePressableProps) {
  const [scale] = useState(() => new Animated.Value(1));

  const handlePressIn = (e: GestureResponderEvent) => {
    if (!disabled) {
      Animated.spring(scale, {
        toValue: scaleTo,
        damping: 18,
        stiffness: 360,
        useNativeDriver: true,
      }).start();
    }
    onPressIn?.(e);
  };

  const handlePressOut = (e: GestureResponderEvent) => {
    Animated.spring(scale, {
      toValue: 1,
      damping: 15,
      stiffness: 260,
      useNativeDriver: true,
    }).start();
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
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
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
 * Subtle fade + upward slide entrance for screen transitions, banners, and lists.
 */
export function FadeSlideIn({
  children,
  style,
  offsetY = 8,
  duration = 190,
  delay = 0,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  offsetY?: number;
  duration?: number;
  delay?: number;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(offsetY));

  useEffect(() => {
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
  }, [delay, duration, opacity, translateY]);

  return (
    <Animated.View
      style={[{ opacity, transform: [{ translateY }] }, style]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Spring scale pop whenever `triggerKey` changes (e.g., cart count, stock count, PIN dot).
 */
export function AnimatedPop({
  triggerKey,
  peakScale = 1.16,
  style,
  children,
}: {
  triggerKey: string | number | boolean;
  peakScale?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const [scale] = useState(() => new Animated.Value(1));
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    scale.setValue(peakScale);
    Animated.spring(scale, {
      toValue: 1,
      damping: 11,
      stiffness: 280,
      useNativeDriver: true,
    }).start();
  }, [peakScale, scale, triggerKey]);

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      {children}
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
  const [translateX] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (shakeKey <= 0) return;
    translateX.setValue(0);
    Animated.sequence([
      Animated.timing(translateX, {
        toValue: -10,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: 10,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: -7,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: 7,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: 0,
        duration: 45,
        useNativeDriver: true,
      }),
    ]).start();
  }, [shakeKey, translateX]);

  return (
    <Animated.View style={[{ transform: [{ translateX }] }, style]}>
      {children}
    </Animated.View>
  );
}
