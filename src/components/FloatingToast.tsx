import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { type ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { useReducedMotion } from './Motion';
import { DOCK_TOP_EDGE } from './TabBar';

export interface FloatingToastData {
  id: number;
  text: string;
  tone?: 'ok' | 'warn' | 'error';
  actionLabel?: string;
  actionLoading?: boolean;
  onAction?: () => void;
}

export interface FloatingToastProps {
  toast: FloatingToastData | null;
  onDismiss?: () => void;
  /** Extra vertical offset above the floating tab bar (e.g., when POS cart bar is open). */
  extraBottomOffset?: number;
}

/**
 * Sleek native slide-up & fade-out floating toast anchored cleanly above the floating nav bar.
 */
export function FloatingToast({
  toast,
  onDismiss,
  extraBottomOffset = 0,
}: FloatingToastProps) {
  const { theme } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [lastToast, setLastToast] = useState<FloatingToastData | null>(toast);
  const [opacity] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(16));
  const lastAnimatedIdRef = useRef<number | null>(null);

  if (toast && toast !== lastToast) {
    setLastToast(toast);
  }

  const activeToast = toast ?? (reducedMotion ? null : lastToast);

  useEffect(() => {
    if (toast) {
      const isNew = toast.id !== lastAnimatedIdRef.current;
      lastAnimatedIdRef.current = toast.id;

      if (isNew) {
        if (reducedMotion) {
          opacity.setValue(1);
          translateY.setValue(0);
        } else {
          opacity.setValue(0);
          translateY.setValue(16);
          Animated.parallel([
            Animated.timing(opacity, {
              toValue: 1,
              duration: 180,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(translateY, {
              toValue: 0,
              duration: 200,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
          ]).start();
        }
      }
    } else if (lastToast) {
      lastAnimatedIdRef.current = null;
      if (reducedMotion) {
        opacity.setValue(0);
        return;
      }
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 0,
          duration: 150,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 12,
          duration: 150,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          setLastToast(null);
        }
      });
    }
  }, [lastToast, opacity, reducedMotion, toast, translateY]);

  if (!activeToast) {
    return null;
  }

  const rendered = activeToast;

  const tone = rendered.tone ?? 'ok';
  const iconName =
    tone === 'error'
      ? 'alert-circle-outline'
      : tone === 'warn'
        ? 'alert-outline'
        : 'check-circle-outline';
  const iconColor =
    tone === 'error'
      ? theme.dangerText
      : tone === 'warn'
        ? theme.warnText
        : theme.sheetAccent;

  return (
    <Animated.View
      style={[
        styles.wrap,
        {
          bottom: DOCK_TOP_EDGE + 12 + extraBottomOffset,
          opacity,
          transform: [{ translateY }],
        },
      ]}
      pointerEvents="box-none"
    >
      <View style={styles.toast} accessibilityRole="alert">
        <Pressable style={styles.mainTap} onPress={onDismiss}>
          <MaterialCommunityIcons name={iconName} size={20} color={iconColor} />
          <Text style={styles.text} numberOfLines={2}>
            {rendered.text}
          </Text>
        </Pressable>

        {rendered.actionLabel && rendered.onAction ? (
          <Pressable
            style={({ pressed }) => [
              styles.actionBtn,
              pressed && styles.actionBtnPressed,
            ]}
            disabled={rendered.actionLoading}
            onPress={rendered.onAction}
          >
            <Text style={styles.actionText}>
              {rendered.actionLoading ? '...' : rendered.actionLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    wrap: {
      position: 'absolute',
      left: 16,
      right: 16,
    },
    toast: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      backgroundColor: theme.sheetSurface,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.sheetBorder,
      paddingLeft: 14,
      paddingRight: 8,
      paddingVertical: 10,
      elevation: theme.isDark ? 10 : 6,
      shadowColor: theme.isDark ? '#000000' : '#0F172A',
      shadowOpacity: theme.isDark ? 0.45 : 0.1,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
    },
    mainTap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    text: {
      flex: 1,
      fontSize: 13,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
      lineHeight: 18,
    },
    actionBtn: {
      minHeight: 36,
      paddingHorizontal: 12,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionBtnPressed: {
      backgroundColor: theme.accentTranslucent,
    },
    actionText: {
      fontSize: 13,
      fontFamily: FONTS.bold,
      color: theme.sheetAccent,
    },
  });
}
