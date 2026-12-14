import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FLOATING_TAB_CLEARANCE, type ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { hapticError, hapticSuccess } from '../utils/haptics';
import { AnimatedPop, ScalePressable, ShakeView } from './Motion';

export interface OwnerLockGateProps {
  screenLabel: string;
  pinLength: number;
  biometricAvailable: boolean;
  biometricLabel: string;
  onVerifyPin: (pin: string) => Promise<boolean>;
  onBiometricUnlock: () => Promise<boolean>;
  onUnlocked: () => void;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['Clear', '0', '⌫'],
] as const;

export function OwnerLockGate({
  screenLabel,
  pinLength,
  biometricAvailable,
  biometricLabel,
  onVerifyPin,
  onBiometricUnlock,
  onUnlocked,
}: OwnerLockGateProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [entered, setEntered] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);

  const handleDigitPress = async (key: string) => {
    if (checking) return;
    setErrorText(null);

    if (key === 'Clear') {
      setEntered('');
      return;
    }
    if (key === '⌫') {
      setEntered((prev) => prev.slice(0, -1));
      return;
    }

    if (entered.length >= 6) return;
    const next = entered + key;
    setEntered(next);

    if (next.length === pinLength) {
      setChecking(true);
      try {
        const ok = await onVerifyPin(next);
        if (ok) {
          hapticSuccess();
          setEntered('');
          onUnlocked();
        } else {
          hapticError();
          setShakeKey((k) => k + 1);
          setErrorText('Wrong PIN. Try again.');
          setEntered('');
        }
      } finally {
        setChecking(false);
      }
    }
  };

  const handleBiometricPress = async () => {
    setErrorText(null);
    const ok = await onBiometricUnlock();
    if (ok) {
      hapticSuccess();
      setEntered('');
      onUnlocked();
    } else {
      hapticError();
      setShakeKey((k) => k + 1);
      setErrorText('Cancelled. Enter your PIN.');
    }
  };

  const dotCount = Math.max(4, Math.min(6, pinLength));

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.badge}>LOCKED</Text>
        <Text style={styles.title}>Unlock {screenLabel}</Text>
        <Text style={styles.subtitle}>Enter your {dotCount}-digit PIN.</Text>

        <ShakeView shakeKey={shakeKey} style={styles.dotsRow}>
          {Array.from({ length: dotCount }).map((_, idx) => {
            const filled = idx < entered.length;
            return (
              <AnimatedPop
                key={idx}
                triggerKey={filled}
                peakScale={filled ? 1.32 : 0.9}
              >
                <View style={[styles.dot, filled && styles.dotFilled]} />
              </AnimatedPop>
            );
          })}
        </ShakeView>

        {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

        <View style={styles.keypad}>
          {KEYPAD_ROWS.map((row, rowIdx) => (
            <View key={rowIdx} style={styles.keypadRow}>
              {row.map((key) => {
                const isUtil = key === 'Clear' || key === '⌫';
                return (
                  <ScalePressable
                    key={key}
                    scaleTo={0.91}
                    haptic="tap"
                    style={styles.flexOne}
                    contentStyle={[
                      styles.keyBtn,
                      isUtil && styles.keyBtnUtility,
                    ]}
                    onPress={() => {
                      handleDigitPress(key).catch(() => {});
                    }}
                  >
                    <Text
                      style={[
                        styles.keyText,
                        isUtil && styles.keyUtilityText,
                      ]}
                    >
                      {key}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>
          ))}
        </View>

        {biometricAvailable ? (
          <ScalePressable
            scaleTo={0.96}
            haptic="tap"
            style={styles.bioWrap}
            contentStyle={styles.bioBtn}
            onPress={() => {
              handleBiometricPress().catch(() => {});
            }}
          >
            <Text style={styles.bioBtnText}>Use {biometricLabel}</Text>
          </ScalePressable>
        ) : null}
      </View>
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: theme.background,
    justifyContent: 'center',
    padding: 16,
    paddingBottom: FLOATING_TAB_CLEARANCE,
  },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    gap: 12,
  },
  badge: {
    backgroundColor: theme.accentTranslucent,
    borderWidth: 1,
    borderColor: theme.accentBorder,
    color: theme.accentBright,
    fontSize: 10,
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.8,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  title: {
    fontSize: 20,
    fontFamily: FONTS.extraBold,
    color: theme.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: theme.textSecondary,
    textAlign: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 16,
    marginVertical: 10,
  },
  dot: {
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: theme.borderStrong,
    backgroundColor: 'transparent',
  },
  dotFilled: {
    borderColor: theme.accent,
    backgroundColor: theme.accent,
  },
  errorText: {
    color: theme.dangerText,
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    textAlign: 'center',
  },
  keypad: {
    width: '100%',
    maxWidth: 284,
    gap: 10,
    marginTop: 4,
  },
  keypadRow: {
    flexDirection: 'row',
    gap: 10,
  },
  keyBtn: {
    minHeight: 56,
    borderRadius: 14,
    backgroundColor: theme.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyBtnUtility: {
    backgroundColor: theme.surfaceSubtle,
  },
  keyText: {
    fontSize: 21,
    fontFamily: FONTS.bold,
    color: theme.textPrimary,
  },
  keyUtilityText: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: theme.textSecondary,
  },
  bioWrap: {
    width: '100%',
    maxWidth: 284,
    marginTop: 6,
  },
  bioBtn: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: theme.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bioBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontFamily: FONTS.bold,
  },
  });
}
