import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { CreateProductInput } from '../services';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { hapticError } from '../utils/haptics';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { BottomSheet, SheetPrimaryButton } from './BottomSheet';
import { FadeSlideIn, ScalePressable, ShakeView } from './Motion';

export interface AddProductModalProps {
  visible: boolean;
  existingCategories: readonly string[];
  onClose: () => void;
  onCreateProduct: (input: CreateProductInput) => Promise<void>;
}

const DEFAULT_CATEGORIES = [
  'Instant Noodles',
  'Canned Goods',
  'Beverages',
  'Cooking Essentials',
  'Snacks',
  'Household & Care',
] as const;

export function AddProductModal({
  visible,
  existingCategories,
  onClose,
  onCreateProduct,
}: AddProductModalProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState('Beverages');
  const [customCategoryMode, setCustomCategoryMode] = useState(false);
  const [customCategoryText, setCustomCategoryText] = useState('');
  const [unitPriceText, setUnitPriceText] = useState('');
  const [costPriceText, setCostPriceText] = useState('');
  const [initialStockText, setInitialStockText] = useState('12');
  const [thresholdText, setThresholdText] = useState('5');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const categoryChoices = useMemo(
    () => Array.from(new Set([...DEFAULT_CATEGORIES, ...existingCategories])),
    [existingCategories]
  );

  const resetForm = () => {
    setName('');
    setBarcode('');
    setCategory('Beverages');
    setCustomCategoryMode(false);
    setCustomCategoryText('');
    setUnitPriceText('');
    setCostPriceText('');
    setInitialStockText('12');
    setThresholdText('5');
    setErrorMessage(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const fail = (msg: string) => {
    hapticError();
    setShakeKey((k) => k + 1);
    setErrorMessage(msg);
  };

  const handleSubmit = async () => {
    const trimmedName = name.trim();
    const resolvedCategory = customCategoryMode
      ? customCategoryText.trim() || 'General'
      : category.trim() || 'General';
    const unitPrice = Number.parseFloat(unitPriceText);
    const costPrice =
      costPriceText.trim().length > 0
        ? Number.parseFloat(costPriceText)
        : unitPrice;
    const initialStock = Number.parseInt(initialStockText || '0', 10);
    const lowStockThreshold = Number.parseInt(thresholdText || '5', 10);

    if (!trimmedName) {
      fail('Enter an item name.');
      return;
    }
    if (customCategoryMode && !customCategoryText.trim()) {
      fail('Enter a custom category name.');
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      fail('Enter a valid sell price.');
      return;
    }
    if (!Number.isFinite(costPrice) || costPrice < 0) {
      fail('Enter a valid buy cost.');
      return;
    }
    if (!Number.isInteger(initialStock) || initialStock < 0) {
      fail('Start stock must be 0 or more.');
      return;
    }
    if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0) {
      fail('Low alert must be 0 or more.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      await onCreateProduct({
        name: trimmedName,
        barcode: barcode.trim() || null,
        category: resolvedCategory,
        unitPrice,
        costPrice,
        initialStock,
        lowStockThreshold,
      });
      resetForm();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save item.';
      if (/UNIQUE constraint failed.*barcode/i.test(msg)) {
        fail('That barcode is already used.');
      } else {
        fail(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <BottomSheet
        visible={visible}
        title="Add Item"
        dismissible={!submitting}
        onClose={handleClose}
        footer={
          <SheetPrimaryButton
            label="Save Item"
            loading={submitting}
            onPress={() => {
              handleSubmit().catch(() => {});
            }}
          />
        }
      >
        <ShakeView shakeKey={shakeKey} style={styles.formBody}>
          <View style={styles.field}>
            <Text style={styles.label}>Item Name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Bear Brand 33g"
              placeholderTextColor={theme.textMuted}
              value={name}
              onChangeText={(v) => {
                setName(v);
                setErrorMessage(null);
              }}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Barcode (optional)</Text>
            <View style={styles.barcodeRow}>
              <TextInput
                style={[styles.input, styles.barcodeInput]}
                placeholder="Scan or enter code"
                placeholderTextColor={theme.textMuted}
                keyboardType="number-pad"
                value={barcode}
                onChangeText={(v) => {
                  setBarcode(v);
                  setErrorMessage(null);
                }}
              />
              <ScalePressable
                scaleTo={0.94}
                haptic="tap"
                contentStyle={styles.scanBtn}
                onPress={() => setScannerOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Scan barcode"
              >
                <MaterialCommunityIcons
                  name="barcode-scan"
                  size={22}
                  color={theme.textPrimary}
                />
              </ScalePressable>
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Category</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {categoryChoices.map((cat) => {
                const active = !customCategoryMode && category === cat;
                return (
                  <ScalePressable
                    key={cat}
                    scaleTo={0.95}
                    haptic="select"
                    contentStyle={[styles.chip, active && styles.chipActive]}
                    onPress={() => {
                      setCustomCategoryMode(false);
                      setCategory(cat);
                      setErrorMessage(null);
                    }}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      {cat}
                    </Text>
                  </ScalePressable>
                );
              })}
              <ScalePressable
                scaleTo={0.95}
                haptic="select"
                contentStyle={[
                  styles.chip,
                  customCategoryMode && styles.chipActive,
                ]}
                onPress={() => {
                  setCustomCategoryMode(true);
                  setErrorMessage(null);
                }}
              >
                <Text
                  style={[
                    styles.chipText,
                    customCategoryMode && styles.chipTextActive,
                  ]}
                >
                  + Custom
                </Text>
              </ScalePressable>
            </ScrollView>

            {customCategoryMode ? (
              <FadeSlideIn offsetY={-4} duration={150}>
                <TextInput
                  style={styles.input}
                  placeholder="Enter category name"
                  placeholderTextColor={theme.textMuted}
                  value={customCategoryText}
                  onChangeText={(v) => {
                    setCustomCategoryText(v);
                    setErrorMessage(null);
                  }}
                  autoFocus
                />
              </FadeSlideIn>
            ) : null}
          </View>

          <View style={styles.twoCol}>
            <View style={styles.colField}>
              <Text style={styles.label}>Sell Price (₱)</Text>
              <TextInput
                style={styles.numericInput}
                keyboardType="decimal-pad"
                placeholder="15.00"
                placeholderTextColor={theme.textMuted}
                value={unitPriceText}
                onChangeText={(v) => {
                  setUnitPriceText(v);
                  setErrorMessage(null);
                }}
              />
            </View>
            <View style={styles.colField}>
              <Text style={styles.label}>Buy Cost (₱)</Text>
              <TextInput
                style={styles.numericInput}
                keyboardType="decimal-pad"
                placeholder="12.50"
                placeholderTextColor={theme.textMuted}
                value={costPriceText}
                onChangeText={setCostPriceText}
              />
            </View>
          </View>

          <View style={styles.twoCol}>
            <View style={styles.colField}>
              <Text style={styles.label}>Start Stock</Text>
              <TextInput
                style={styles.numericInput}
                keyboardType="number-pad"
                placeholder="12"
                placeholderTextColor={theme.textMuted}
                value={initialStockText}
                onChangeText={setInitialStockText}
              />
            </View>
            <View style={styles.colField}>
              <Text style={styles.label}>Low Alert</Text>
              <TextInput
                style={styles.numericInput}
                keyboardType="number-pad"
                placeholder="5"
                placeholderTextColor={theme.textMuted}
                value={thresholdText}
                onChangeText={setThresholdText}
              />
            </View>
          </View>

          {errorMessage ? (
            <Text style={styles.errorText}>{errorMessage}</Text>
          ) : null}
        </ShakeView>
      </BottomSheet>

      <BarcodeScannerModal
        visible={scannerOpen}
        title="Scan Barcode"
        onClose={() => setScannerOpen(false)}
        onBarcodeDetected={(code) => {
          setBarcode(code);
          setScannerOpen(false);
        }}
      />
    </>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    formBody: {
      gap: 14,
      paddingBottom: 4,
    },
    field: {
      gap: 6,
    },
    twoCol: {
      flexDirection: 'row',
      gap: 10,
    },
    colField: {
      flex: 1,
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
      minHeight: 48,
      fontSize: 15,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
      backgroundColor: theme.sheetInputBg,
    },
    numericInput: {
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      minHeight: 48,
      fontSize: 16,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
      backgroundColor: theme.sheetInputBg,
    },
    barcodeRow: {
      flexDirection: 'row',
      gap: 8,
      alignItems: 'center',
    },
    barcodeInput: {
      flex: 1,
    },
    scanBtn: {
      backgroundColor: theme.sheetInputBg,
      borderRadius: 12,
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipRow: {
      gap: 6,
      paddingVertical: 2,
    },
    chip: {
      paddingHorizontal: 13,
      minHeight: 36,
      borderRadius: 999,
      backgroundColor: theme.sheetInputBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipActive: {
      backgroundColor: theme.accentTranslucent,
    },
    chipText: {
      fontSize: 12.5,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    chipTextActive: {
      color: theme.sheetAccent,
      fontFamily: FONTS.bold,
    },
    errorText: {
      color: theme.dangerText,
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
    },
  });
}
