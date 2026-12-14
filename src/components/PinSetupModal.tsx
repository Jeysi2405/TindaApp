import React, { useMemo, useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { hapticError } from '../utils/haptics';
import { ScalePressable, ShakeView } from './Motion';

export interface PinSetupModalProps {
  visible: boolean;
  mode: 'enable' | 'disable';
  biometricAvailable: boolean;
  biometricLabel: string;
  onClose: () => void;
  onEnablePin: (pin: string, enableBiometrics: boolean) => Promise<void>;
  onDisablePin: (currentPin: string) => Promise<void>;
}

export function PinSetupModal({
  visible,
  mode,
  biometricAvailable,
  biometricLabel,
  onClose,
  onEnablePin,
  onDisablePin,
}: PinSetupModalProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [useBiometrics, setUseBiometrics] = useState(biometricAvailable);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const reset = () => {
    setPin('');
    setConfirmPin('');
    setErrorText(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const fail = (msg: string) => {
    hapticError();
    setShakeKey((k) => k + 1);
    setErrorText(msg);
  };

  const handleSubmit = async () => {
    if (!/^\d{4,6}$/.test(pin)) {
      fail('Enter 4 to 6 numbers.');
      return;
    }

    if (mode === 'enable' && pin !== confirmPin) {
      fail('PINs do not match.');
      return;
    }

    setSubmitting(true);
    setErrorText(null);
    try {
      if (mode === 'enable') {
        await onEnablePin(pin, biometricAvailable && useBiometrics);
      } else {
        await onDisablePin(pin);
      }
      reset();
      onClose();
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Wrong PIN. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <View style={styles.backdrop}>
        <ShakeView shakeKey={shakeKey} style={styles.card}>
          <Text style={styles.title}>
            {mode === 'enable' ? 'Set Owner PIN' : 'Turn Off PIN'}
          </Text>
          <Text style={styles.subtitle}>
            {mode === 'enable'
              ? 'Locks Restock, Sales, and Settings. Selling stays open.'
              : 'Enter your current PIN to turn it off.'}
          </Text>

          <Text style={styles.label}>
            {mode === 'enable' ? 'New PIN (4–6 numbers)' : 'Current PIN'}
          </Text>
          <TextInput
            style={styles.input}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            placeholder="••••"
            placeholderTextColor={theme.textMuted}
            value={pin}
            onChangeText={(v) => {
              setPin(v.replace(/[^0-9]/g, ''));
              setErrorText(null);
            }}
          />

          {mode === 'enable' ? (
            <>
              <Text style={styles.label}>Confirm PIN</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                placeholder="••••"
                placeholderTextColor={theme.textMuted}
                value={confirmPin}
                onChangeText={(v) => {
                  setConfirmPin(v.replace(/[^0-9]/g, ''));
                  setErrorText(null);
                }}
              />

              {biometricAvailable ? (
                <ScalePressable
                  scaleTo={0.97}
                  haptic="select"
                  contentStyle={[
                    styles.bioToggle,
                    useBiometrics && styles.bioToggleActive,
                  ]}
                  onPress={() => setUseBiometrics((v) => !v)}
                >
                  <Text
                    style={[
                      styles.bioToggleText,
                      useBiometrics && styles.bioToggleTextActive,
                    ]}
                  >
                    {useBiometrics
                      ? `✓ Also use ${biometricLabel}`
                      : `Use ${biometricLabel}`}
                  </Text>
                </ScalePressable>
              ) : null}
            </>
          ) : null}

          {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

          <View style={styles.actions}>
            <ScalePressable
              scaleTo={0.96}
              haptic="tap"
              style={styles.flexOne}
              contentStyle={styles.cancelBtn}
              onPress={handleClose}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </ScalePressable>
            <ScalePressable
              scaleTo={0.96}
              haptic="medium"
              style={styles.flexOne}
              contentStyle={[
                styles.confirmBtn,
                mode === 'disable' && styles.disableBtn,
                submitting && styles.disabledBtn,
              ]}
              disabled={submitting}
              onPress={() => {
                handleSubmit().catch(() => {});
              }}
            >
              <Text style={styles.confirmText}>
                {submitting
                  ? 'Saving...'
                  : mode === 'enable'
                    ? 'Turn On'
                    : 'Turn Off'}
              </Text>
            </ScalePressable>
          </View>
        </ShakeView>
      </View>
    </Modal>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: theme.backdrop,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 18,
    gap: 10,
  },
  title: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: theme.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: theme.textSecondary,
    lineHeight: 19,
  },
  label: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: theme.textSecondary,
    textTransform: 'uppercase',
    marginTop: 4,
    letterSpacing: 0.4,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 20,
    fontFamily: FONTS.extraBold,
    letterSpacing: 6,
    color: theme.textPrimary,
    backgroundColor: theme.surfaceSubtle,
  },
  bioToggle: {
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    backgroundColor: theme.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.border,
    marginTop: 4,
  },
  bioToggleActive: {
    backgroundColor: theme.accentTranslucent,
    borderColor: theme.accent,
  },
  bioToggleText: {
    fontSize: 13,
    fontFamily: FONTS.semiBold,
    color: theme.textSecondary,
  },
  bioToggleTextActive: {
    color: theme.accentBright,
  },
  errorText: {
    color: theme.dangerText,
    fontSize: 12,
    fontFamily: FONTS.semiBold,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  cancelBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: theme.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontFamily: FONTS.semiBold,
    color: theme.textPrimary,
    fontSize: 14,
  },
  confirmBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: theme.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disableBtn: {
    backgroundColor: theme.dangerSolid,
  },
  disabledBtn: {
    backgroundColor: theme.surfaceElevated,
    opacity: 0.6,
  },
  confirmText: {
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
    fontSize: 14,
  },
  });
}
