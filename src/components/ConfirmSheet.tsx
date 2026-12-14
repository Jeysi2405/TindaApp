import React, { useMemo } from 'react';
import { StyleSheet, Text } from 'react-native';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import {
  BottomSheet,
  SheetPrimaryButton,
  SheetQuietButton,
} from './BottomSheet';

export interface ConfirmSheetProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Unified confirmation bottom sheet replacing native system Alert dialogs
 * for destructive or high-impact confirmations (Demo Data, Void Sale, Clear Order).
 */
export function ConfirmSheet({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  onCancel,
  onConfirm,
}: ConfirmSheetProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <BottomSheet
      visible={visible}
      title={title}
      dismissible={!loading}
      onClose={onCancel}
      scrollable={false}
      footer={
        <>
          <SheetPrimaryButton
            label={confirmLabel}
            tone={destructive ? 'danger' : 'primary'}
            loading={loading}
            onPress={onConfirm}
          />
          <SheetQuietButton
            label={cancelLabel}
            disabled={loading}
            onPress={onCancel}
          />
        </>
      }
    >
      <Text style={styles.message}>{message}</Text>
    </BottomSheet>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    message: {
      fontSize: 14.5,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
      lineHeight: 22,
      paddingBottom: 6,
    },
  });
}
