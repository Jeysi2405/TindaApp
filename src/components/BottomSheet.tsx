import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { hapticSelect } from '../utils/haptics';
import { ScalePressable, useReducedMotion } from './Motion';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export interface BottomSheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  dismissible?: boolean;
  headerAction?: React.ReactNode;
  footer?: React.ReactNode;
  scrollable?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

const SAFE_BOTTOM_INSET = Platform.OS === 'ios' ? 30 : 24;

/**
 * Unified native bottom sheet for all TindaApp modals & sheets.
 *
 * - Top corners only (24dp radius), flat bottom flush to screen with gesture-bar inset
 * - Centered 36×4dp drag handle with smooth swipe-down and scrim-tap dismiss
 * - Clean left-aligned title + single borderless 48dp X close icon
 * - Auto-sizes to content (capped at 88% viewport height) with internal scrolling,
 *   sticky footer for primary CTA, and keyboard-safe bottom inset
 */
export function BottomSheet(props: BottomSheetProps) {
  if (!props.visible) {
    return null;
  }
  return <BottomSheetContent {...props} />;
}

function BottomSheetContent({
  title,
  onClose,
  dismissible = true,
  headerAction,
  footer,
  scrollable = true,
  contentContainerStyle,
  children,
}: BottomSheetProps) {
  const { theme } = useAppTheme();
  const { height: windowHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const [backdropOpacity] = useState(
    () => new Animated.Value(reducedMotion ? 1 : 0)
  );
  const [slideY] = useState(() => new Animated.Value(reducedMotion ? 0 : 320));
  const [dragY] = useState(() => new Animated.Value(0));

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
    if (reducedMotion) {
      backdropOpacity.setValue(1);
      slideY.setValue(0);
      return;
    }
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(slideY, {
        toValue: 0,
        damping: 26,
        stiffness: 290,
        mass: 0.85,
        useNativeDriver: true,
      }),
    ]).start();
  }, [backdropOpacity, reducedMotion, slideY]);

  const animateDismiss = useCallback(() => {
    if (!dismissible || isClosing) return;
    setIsClosing(true);
    Keyboard.dismiss();

    if (reducedMotion) {
      onClose();
      return;
    }

    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 165,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(slideY, {
        toValue: 420,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      onClose();
    });
  }, [backdropOpacity, dismissible, isClosing, onClose, reducedMotion, slideY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          dismissible &&
          gesture.dy > 6 &&
          Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.25,
        onPanResponderMove: (_evt, gesture) => {
          if (!dismissible) return;
          dragY.setValue(Math.max(0, gesture.dy));
        },
        onPanResponderRelease: (_evt, gesture) => {
          if (!dismissible) {
            dragY.setValue(0);
            return;
          }
          if (gesture.dy > 85 || gesture.vy > 0.65) {
            slideY.setValue(Math.max(0, gesture.dy));
            dragY.setValue(0);
            animateDismiss();
          } else {
            Animated.spring(dragY, {
              toValue: 0,
              damping: 24,
              stiffness: 300,
              useNativeDriver: true,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(dragY, {
            toValue: 0,
            damping: 24,
            stiffness: 300,
            useNativeDriver: true,
          }).start();
        },
      }),
    [animateDismiss, dismissible, dragY, slideY]
  );

  const maxSheetHeight = Math.round(windowHeight * 0.88);
  const bottomInset = keyboardVisible ? 12 : SAFE_BOTTOM_INSET;
  const combinedTranslateY = Animated.add(slideY, dragY);
  const dragBackdropFactor = dragY.interpolate({
    inputRange: [0, 320],
    outputRange: [1, 0.25],
    extrapolate: 'clamp',
  });
  const effectiveScrimOpacity = Animated.multiply(
    backdropOpacity,
    dragBackdropFactor
  );

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={animateDismiss}
    >
      <View style={styles.root}>
        <Animated.View
          pointerEvents="none"
          style={[styles.scrimFill, { opacity: effectiveScrimOpacity }]}
        />

        <KeyboardAvoidingView
          style={styles.kav}
          behavior="padding"
          keyboardVerticalOffset={0}
        >
          <Pressable
            style={styles.scrimTapTarget}
            onPress={animateDismiss}
            accessibilityLabel="Dismiss sheet"
          />

          <Animated.View
            style={[
              styles.sheet,
              {
                maxHeight: maxSheetHeight,
                transform: [{ translateY: combinedTranslateY }],
              },
            ]}
          >
            {/* Drag handle + clean single-line header */}
            <View {...panResponder.panHandlers}>
              <View style={styles.handleZone}>
                <View style={styles.handle} />
              </View>

              <View style={styles.header}>
                <Text style={styles.title} numberOfLines={1}>
                  {title}
                </Text>

                <View style={styles.headerRight}>
                  {headerAction}
                  {dismissible ? (
                    <Pressable
                      style={({ pressed }) => [
                        styles.closeBtn,
                        pressed && styles.closeBtnPressed,
                      ]}
                      onPress={() => {
                        hapticSelect();
                        animateDismiss();
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Close ${title}`}
                    >
                      <MaterialCommunityIcons
                        name="close"
                        size={22}
                        color={theme.textSecondary}
                      />
                    </Pressable>
                  ) : (
                    <View style={styles.closePlaceholder} />
                  )}
                </View>
              </View>
            </View>

            {/* Body */}
            {scrollable ? (
              <ScrollView
                style={styles.scroll}
                contentContainerStyle={[
                  styles.scrollContent,
                  !footer && { paddingBottom: bottomInset },
                  contentContainerStyle,
                ]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                bounces={false}
              >
                {children}
              </ScrollView>
            ) : (
              <View
                style={[
                  styles.nonScrollBody,
                  !footer && { paddingBottom: bottomInset },
                  contentContainerStyle,
                ]}
              >
                {children}
              </View>
            )}

            {/* Sticky Footer */}
            {footer ? (
              <View style={[styles.footer, { paddingBottom: bottomInset }]}>
                {footer}
              </View>
            ) : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

/**
 * Single solid primary CTA button (Hick's Law).
 * Uses emerald green (#10B981 dark / #059669 light) or rose red for destructive confirmation only.
 */
export function SheetPrimaryButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  tone = 'primary',
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  tone?: 'primary' | 'danger';
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const isDisabled = disabled || loading;

  return (
    <ScalePressable
      scaleTo={0.98}
      haptic="medium"
      style={style}
      contentStyle={[
        styles.primaryBtn,
        tone === 'danger' && styles.primaryBtnDanger,
        isDisabled && styles.primaryBtnDisabled,
      ]}
      disabled={isDisabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {loading ? (
        <ActivityIndicator size="small" color="#FFFFFF" />
      ) : (
        <Text style={styles.primaryBtnText}>{label}</Text>
      )}
    </ScalePressable>
  );
}

/**
 * Quiet secondary action button — borderless text by default, or subtle flat tonal fill.
 */
export function SheetQuietButton({
  label,
  icon,
  onPress,
  disabled = false,
  variant = 'text',
  tone = 'default',
  style,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'text' | 'tonal';
  tone?: 'default' | 'danger';
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const textColor =
    tone === 'danger'
      ? theme.dangerText
      : variant === 'tonal'
        ? theme.textPrimary
        : theme.textSecondary;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.quietBtn,
        variant === 'tonal' && styles.quietBtnTonal,
        pressed && !disabled && styles.quietBtnPressed,
        disabled && styles.quietBtnDisabled,
        style,
      ]}
      disabled={disabled}
      onPress={() => {
        hapticSelect();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {icon ? (
        <MaterialCommunityIcons name={icon} size={20} color={textColor} />
      ) : null}
      <Text style={[styles.quietBtnText, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * Native 56dp flat action row with bare 22dp icon (no boxed icon containers).
 */
export function SheetActionRow({
  icon,
  iconColor,
  title,
  subtitle,
  trailingValue,
  loading = false,
  destructive = false,
  disabled = false,
  showChevron = true,
  onPress,
}: {
  icon?: IconName;
  iconColor?: string;
  title: string;
  subtitle?: string;
  trailingValue?: string;
  loading?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  showChevron?: boolean;
  onPress: () => void;
}) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const resolvedIconColor =
    iconColor ?? (destructive ? theme.dangerText : theme.textSecondary);

  return (
    <Pressable
      style={({ pressed }) => [
        styles.actionRow,
        pressed && !disabled && styles.actionRowPressed,
        disabled && styles.actionRowDisabled,
      ]}
      disabled={disabled || loading}
      onPress={() => {
        hapticSelect();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      {icon ? (
        <View style={styles.actionIconSlot}>
          <MaterialCommunityIcons
            name={icon}
            size={22}
            color={resolvedIconColor}
          />
        </View>
      ) : null}

      <View style={styles.actionTextBlock}>
        <Text
          style={[
            styles.actionTitle,
            destructive && styles.actionTitleDestructive,
          ]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.actionSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {loading ? (
        <ActivityIndicator size="small" color={theme.sheetAccent} />
      ) : (
        <View style={styles.actionRight}>
          {trailingValue ? (
            <Text style={styles.actionTrailingValue}>{trailingValue}</Text>
          ) : null}
          {showChevron ? (
            <MaterialCommunityIcons
              name="chevron-right"
              size={20}
              color={destructive ? theme.dangerText : theme.textMuted}
            />
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

/**
 * Clean flat key-value row for receipts and diagnostics.
 */
export function SheetInfoRow({
  label,
  value,
  valueTone = 'default',
}: {
  label: string;
  value: string;
  valueTone?: 'default' | 'accent' | 'ok' | 'warn' | 'danger';
}) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const valueColor =
    valueTone === 'accent'
      ? theme.sheetAccent
      : valueTone === 'ok'
        ? theme.okText
        : valueTone === 'warn'
          ? theme.warnText
          : valueTone === 'danger'
            ? theme.dangerText
            : theme.textPrimary;

  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, { color: valueColor }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

/**
 * Crisp 1px hairline divider for flat bottom sheet sections.
 */
export function SheetDivider({ insetLeft = 0 }: { insetLeft?: number }) {
  const { theme } = useAppTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: theme.sheetDivider,
        marginLeft: insetLeft,
      }}
    />
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    root: {
      flex: 1,
    },
    scrimFill: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: theme.sheetScrim,
    },
    kav: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    scrimTapTarget: {
      flex: 1,
    },
    sheet: {
      backgroundColor: theme.sheetSurface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderTopColor: theme.sheetBorder,
      overflow: 'hidden',
    },
    handleZone: {
      paddingTop: 10,
      paddingBottom: 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    handle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.handle,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingLeft: 20,
      paddingRight: 8,
      minHeight: 52,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.sheetDivider,
    },
    title: {
      flex: 1,
      fontSize: 18,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
      paddingRight: 8,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    closeBtn: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeBtnPressed: {
      backgroundColor: theme.sheetInputBg,
    },
    closePlaceholder: {
      width: 12,
      height: 48,
    },
    scroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    scrollContent: {
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 16,
    },
    nonScrollBody: {
      flexShrink: 1,
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 16,
    },
    footer: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.sheetDivider,
      paddingHorizontal: 20,
      paddingTop: 12,
      gap: 6,
      backgroundColor: theme.sheetSurface,
    },
    primaryBtn: {
      backgroundColor: theme.sheetAccent,
      minHeight: 50,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 18,
    },
    primaryBtnDanger: {
      backgroundColor: theme.dangerSolid,
    },
    primaryBtnDisabled: {
      opacity: 0.42,
    },
    primaryBtnText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontFamily: FONTS.bold,
    },
    quietBtn: {
      minHeight: 44,
      borderRadius: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      paddingHorizontal: 14,
    },
    quietBtnTonal: {
      backgroundColor: theme.sheetInputBg,
    },
    quietBtnPressed: {
      backgroundColor: theme.sheetInputBg,
      opacity: 0.85,
    },
    quietBtnDisabled: {
      opacity: 0.45,
    },
    quietBtnText: {
      fontSize: 14,
      fontFamily: FONTS.semiBold,
    },
    actionRow: {
      minHeight: 56,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    actionRowPressed: {
      opacity: 0.65,
    },
    actionRowDisabled: {
      opacity: 0.5,
    },
    actionIconSlot: {
      width: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionTextBlock: {
      flex: 1,
      gap: 2,
    },
    actionTitle: {
      fontSize: 15,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
    },
    actionTitleDestructive: {
      color: theme.dangerText,
      fontFamily: FONTS.semiBold,
    },
    actionSubtitle: {
      fontSize: 12.5,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
    },
    actionRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    actionTrailingValue: {
      fontSize: 13.5,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    infoRow: {
      minHeight: 48,
      paddingVertical: 8,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 16,
    },
    infoLabel: {
      fontSize: 14,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
    },
    infoValue: {
      fontSize: 14,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
      flexShrink: 1,
      textAlign: 'right',
    },
  });
}
