import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DARK_THEME, FLOATING_TAB_CLEARANCE } from '../theme/colors';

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
  const [entered, setEntered] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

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
          setEntered('');
          onUnlocked();
        } else {
          setErrorText('Incorrect PIN. Please try again.');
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
      setEntered('');
      onUnlocked();
    } else {
      setErrorText('Biometric check cancelled. Enter your Owner PIN.');
    }
  };

  const dotCount = Math.max(4, Math.min(6, pinLength));

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.badge}>OWNER LOCK ACTIVE</Text>
        <Text style={styles.title}>Unlock {screenLabel}</Text>
        <Text style={styles.subtitle}>
          Enter your {dotCount}-digit local Owner PIN to view store analytics or
          settings.
        </Text>

        <View style={styles.dotsRow}>
          {Array.from({ length: dotCount }).map((_, idx) => (
            <View
              key={idx}
              style={[styles.dot, idx < entered.length && styles.dotFilled]}
            />
          ))}
        </View>

        {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

        <View style={styles.keypad}>
          {KEYPAD_ROWS.map((row, rowIdx) => (
            <View key={rowIdx} style={styles.keypadRow}>
              {row.map((key) => (
                <Pressable
                  key={key}
                  style={({ pressed }) => [
                    styles.keyBtn,
                    (key === 'Clear' || key === '⌫') && styles.keyBtnUtility,
                    pressed && styles.keyBtnPressed,
                  ]}
                  onPress={() => {
                    handleDigitPress(key).catch(() => {});
                  }}
                >
                  <Text
                    style={[
                      styles.keyText,
                      (key === 'Clear' || key === '⌫') && styles.keyUtilityText,
                    ]}
                  >
                    {key}
                  </Text>
                </Pressable>
              ))}
            </View>
          ))}
        </View>

        {biometricAvailable ? (
          <Pressable
            style={({ pressed }) => [
              styles.bioBtn,
              pressed && styles.keyBtnPressed,
            ]}
            onPress={() => {
              handleBiometricPress().catch(() => {});
            }}
          >
            <Text style={styles.bioBtnText}>
              Unlock with {biometricLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DARK_THEME.background,
    justifyContent: 'center',
    padding: 16,
    paddingBottom: FLOATING_TAB_CLEARANCE,
  },
  card: {
    backgroundColor: DARK_THEME.surface,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    alignItems: 'center',
    gap: 12,
  },
  badge: {
    backgroundColor: DARK_THEME.warnBg,
    borderWidth: 1,
    borderColor: DARK_THEME.warnBorder,
    color: DARK_THEME.warnText,
    fontSize: 11,
    fontWeight: '900',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
    color: DARK_THEME.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: DARK_THEME.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 14,
    marginVertical: 8,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: DARK_THEME.borderStrong,
    backgroundColor: 'transparent',
  },
  dotFilled: {
    borderColor: DARK_THEME.accentBright,
    backgroundColor: DARK_THEME.accentBright,
  },
  errorText: {
    color: DARK_THEME.dangerText,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  keypad: {
    width: '100%',
    maxWidth: 280,
    gap: 10,
    marginTop: 4,
  },
  keypadRow: {
    flexDirection: 'row',
    gap: 10,
  },
  keyBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: 14,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyBtnUtility: {
    backgroundColor: DARK_THEME.surfaceSubtle,
  },
  keyBtnPressed: {
    opacity: 0.75,
    transform: [{ scale: 0.97 }],
  },
  keyText: {
    fontSize: 22,
    fontWeight: '900',
    color: DARK_THEME.textPrimary,
  },
  keyUtilityText: {
    fontSize: 14,
    fontWeight: '800',
    color: DARK_THEME.textSecondary,
  },
  bioBtn: {
    width: '100%',
    maxWidth: 280,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: DARK_THEME.accentDeep,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  bioBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
