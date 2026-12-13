import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { CreateProductInput } from '../services';
import { DARK_THEME } from '../theme/colors';
import { FONTS } from '../theme/typography';
import { hapticError } from '../utils/haptics';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ScalePressable, ShakeView } from './Motion';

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
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState('Beverages');
  const [unitPriceText, setUnitPriceText] = useState('');
  const [costPriceText, setCostPriceText] = useState('');
  const [initialStockText, setInitialStockText] = useState('12');
  const [thresholdText, setThresholdText] = useState('5');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const categoryChoices = Array.from(
    new Set([...DEFAULT_CATEGORIES, ...existingCategories])
  );

  const resetForm = () => {
    setName('');
    setBarcode('');
    setCategory('Beverages');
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
    const trimmedCategory = category.trim() || 'General';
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
        category: trimmedCategory,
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
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>Add Item</Text>
            <ScalePressable
              scaleTo={0.94}
              haptic="tap"
              contentStyle={styles.closeBtn}
              onPress={handleClose}
            >
              <Text style={styles.closeText}>Close</Text>
            </ScalePressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.formBody}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.field}>
              <Text style={styles.label}>Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Bear Brand 33g"
                placeholderTextColor={DARK_THEME.textMuted}
                value={name}
                onChangeText={(v) => {
                  setName(v);
                  setErrorMessage(null);
                }}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Barcode (Optional)</Text>
              <View style={styles.barcodeRow}>
                <TextInput
                  style={[styles.input, styles.barcodeInput]}
                  placeholder="Scan or type code"
                  placeholderTextColor={DARK_THEME.textMuted}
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
                >
                  <Text style={styles.scanBtnText}>Scan</Text>
                </ScalePressable>
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Category *</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {categoryChoices.map((cat) => {
                  const active = category === cat;
                  return (
                    <ScalePressable
                      key={cat}
                      scaleTo={0.94}
                      haptic="select"
                      contentStyle={[styles.chip, active && styles.chipActive]}
                      onPress={() => setCategory(cat)}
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
              </ScrollView>
              <TextInput
                style={styles.input}
                placeholder="Or type a category"
                placeholderTextColor={DARK_THEME.textMuted}
                value={category}
                onChangeText={setCategory}
              />
            </View>

            <View style={styles.twoCol}>
              <View style={styles.colField}>
                <Text style={styles.label}>Sell Price (₱) *</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  placeholder="15.00"
                  placeholderTextColor={DARK_THEME.textMuted}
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
                  style={styles.input}
                  keyboardType="decimal-pad"
                  placeholder="12.50"
                  placeholderTextColor={DARK_THEME.textMuted}
                  value={costPriceText}
                  onChangeText={setCostPriceText}
                />
              </View>
            </View>

            <View style={styles.twoCol}>
              <View style={styles.colField}>
                <Text style={styles.label}>Start Stock</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="number-pad"
                  placeholder="12"
                  placeholderTextColor={DARK_THEME.textMuted}
                  value={initialStockText}
                  onChangeText={setInitialStockText}
                />
              </View>
              <View style={styles.colField}>
                <Text style={styles.label}>Low Alert At</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="number-pad"
                  placeholder="5"
                  placeholderTextColor={DARK_THEME.textMuted}
                  value={thresholdText}
                  onChangeText={setThresholdText}
                />
              </View>
            </View>

            <ShakeView shakeKey={shakeKey}>
              {errorMessage ? (
                <Text style={styles.errorText}>{errorMessage}</Text>
              ) : null}

              <ScalePressable
                scaleTo={0.97}
                haptic="medium"
                contentStyle={[
                  styles.saveBtn,
                  submitting && styles.saveBtnDisabled,
                ]}
                disabled={submitting}
                onPress={handleSubmit}
              >
                <Text style={styles.saveBtnText}>
                  {submitting ? 'Saving...' : 'Save Item'}
                </Text>
              </ScalePressable>
            </ShakeView>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      <BarcodeScannerModal
        visible={scannerOpen}
        title="Scan Barcode"
        subtitle="Point at the item barcode"
        onClose={() => setScannerOpen(false)}
        onBarcodeDetected={(code) => {
          setBarcode(code);
          setScannerOpen(false);
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: DARK_THEME.backdrop,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: DARK_THEME.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    maxHeight: '90%',
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: DARK_THEME.handle,
    alignSelf: 'center',
    marginTop: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: DARK_THEME.border,
  },
  title: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  closeText: {
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textPrimary,
    fontSize: 12,
  },
  formBody: {
    padding: 18,
    gap: 14,
    paddingBottom: 28,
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
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  input: {
    borderWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: DARK_THEME.textPrimary,
    backgroundColor: DARK_THEME.surfaceSubtle,
  },
  barcodeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  barcodeInput: {
    flex: 1,
  },
  scanBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
    minHeight: 46,
  },
  scanBtnText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 13,
  },
  chipRow: {
    gap: 6,
    paddingBottom: 4,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  chipActive: {
    backgroundColor: DARK_THEME.accentDeep,
    borderColor: DARK_THEME.accent,
  },
  chipText: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textSecondary,
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
  },
  errorText: {
    color: DARK_THEME.dangerText,
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    marginBottom: 8,
  },
  saveBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    minHeight: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  saveBtnDisabled: {
    backgroundColor: DARK_THEME.surfaceElevated,
    opacity: 0.6,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontFamily: FONTS.extraBold,
  },
});
