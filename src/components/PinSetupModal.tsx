import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { hapticError, hapticSelect } from '../utils/haptics';
import {
  BottomSheet,
  SheetDivider,
  SheetPrimaryButton,
  SheetQuietButton,
} from './BottomSheet';
import { ShakeView } from './Motion';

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
      fail('Enter 4 to 6 digits.');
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
      fail(err instanceof Error ? err.message : 'Incorrect PIN.');
    } finally {
      setSubmitting(false);
    }
  };

  const isDisable = mode === 'disable';

  return (
    <BottomSheet
      visible={visible}
      title={isDisable ? 'Turn Off PIN' : 'Set Owner PIN'}
      dismissible={!submitting}
      onClose={handleClose}
      footer={
        <>
          <SheetPrimaryButton
            label={isDisable ? 'Turn Off PIN' : 'Enable PIN'}
            tone={isDisable ? 'danger' : 'primary'}
            loading={submitting}
            onPress={() => {
              handleSubmit().catch(() => {});
            }}
          />
          <SheetQuietButton
            label="Cancel"
            disabled={submitting}
            onPress={handleClose}
          />
        </>
      }
    >
      <ShakeView shakeKey={shakeKey} style={styles.body}>
        <View style={styles.field}>
          <Text style={styles.label}>
            {isDisable ? 'Current PIN' : 'New PIN (4–6 digits)'}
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
        </View>

        {!isDisable ? (
          <>
            <View style={styles.field}>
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
            </View>

            {biometricAvailable ? (
              <>
                <SheetDivider />
                <Pressable
                  style={styles.bioRow}
                  onPress={() => {
                    hapticSelect();
                    setUseBiometrics((v) => !v);
                  }}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: useBiometrics }}
                  accessibilityLabel={biometricLabel}
                >
                  <MaterialCommunityIcons
                    name="fingerprint"
                    size={22}
                    color={
                      useBiometrics ? theme.sheetAccent : theme.textSecondary
                    }
                  />
                  <Text style={styles.bioLabel}>Use {biometricLabel}</Text>
                  <Switch
                    value={useBiometrics}
                    onValueChange={(next) => {
                      hapticSelect();
                      setUseBiometrics(next);
                    }}
                    trackColor={{
                      false: theme.borderStrong,
                      true: theme.accentDeep,
                    }}
                    thumbColor={
                      useBiometrics ? theme.accentBright : theme.textSecondary
                    }
                    ios_backgroundColor={theme.borderStrong}
                  />
                </Pressable>
              </>
            ) : null}
          </>
        ) : null}

        {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
      </ShakeView>
    </BottomSheet>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    body: {
      gap: 14,
      paddingBottom: 4,
    },
    field: {
      gap: 6,
    },
    label: {
      fontSize: 12,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    input: {
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      minHeight: 52,
      fontSize: 22,
      fontFamily: FONTS.extraBold,
      letterSpacing: 8,
      color: theme.textPrimary,
      backgroundColor: theme.sheetInputBg,
    },
    bioRow: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    bioLabel: {
      flex: 1,
      fontSize: 15,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
    },
    errorText: {
      color: theme.dangerText,
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
    },
  });
}
