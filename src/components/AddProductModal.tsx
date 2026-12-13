import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { CreateProductInput } from '../services';
import { DARK_THEME } from '../theme/colors';
import { BarcodeScannerModal } from './BarcodeScannerModal';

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
      setErrorMessage('Please enter a product name.');
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      setErrorMessage('Enter a valid selling price (e.g. 15.00).');
      return;
    }
    if (!Number.isFinite(costPrice) || costPrice < 0) {
      setErrorMessage('Enter a valid cost price.');
      return;
    }
    if (!Number.isInteger(initialStock) || initialStock < 0) {
      setErrorMessage('Initial stock must be 0 or a positive whole number.');
      return;
    }
    if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0) {
      setErrorMessage('Low-stock threshold must be a whole number (0 or more).');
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
      const msg =
        err instanceof Error ? err.message : 'Failed to save product.';
      if (/UNIQUE constraint failed.*barcode/i.test(msg)) {
        setErrorMessage('Another product already uses this barcode.');
      } else {
        setErrorMessage(msg);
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
          <View style={styles.header}>
            <Text style={styles.title}>Add New Product</Text>
            <Pressable style={styles.closeBtn} onPress={handleClose}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.formBody}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.field}>
              <Text style={styles.label}>Product Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Bear Brand Swak Pack 33g"
                placeholderTextColor="#94A3B8"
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
                  placeholder="Scan or type barcode"
                  placeholderTextColor="#94A3B8"
                  value={barcode}
                  onChangeText={(v) => {
                    setBarcode(v);
                    setErrorMessage(null);
                  }}
                />
                <Pressable
                  style={styles.scanBtn}
                  onPress={() => setScannerOpen(true)}
                >
                  <Text style={styles.scanBtnText}>Scan</Text>
                </Pressable>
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
                    <Pressable
                      key={cat}
                      style={[styles.chip, active && styles.chipActive]}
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
                    </Pressable>
                  );
                })}
              </ScrollView>
              <TextInput
                style={styles.input}
                placeholder="Or type custom category"
                placeholderTextColor="#94A3B8"
                value={category}
                onChangeText={setCategory}
              />
            </View>

            <View style={styles.twoCol}>
              <View style={styles.colField}>
                <Text style={styles.label}>Selling Price (₱) *</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  placeholder="15.00"
                  placeholderTextColor="#94A3B8"
                  value={unitPriceText}
                  onChangeText={(v) => {
                    setUnitPriceText(v);
                    setErrorMessage(null);
                  }}
                />
              </View>
              <View style={styles.colField}>
                <Text style={styles.label}>Cost Price (₱)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  placeholder="12.50"
                  placeholderTextColor="#94A3B8"
                  value={costPriceText}
                  onChangeText={setCostPriceText}
                />
              </View>
            </View>

            <View style={styles.twoCol}>
              <View style={styles.colField}>
                <Text style={styles.label}>Starting Stock</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="number-pad"
                  placeholder="12"
                  placeholderTextColor="#94A3B8"
                  value={initialStockText}
                  onChangeText={setInitialStockText}
                />
              </View>
              <View style={styles.colField}>
                <Text style={styles.label}>Low-Stock Alert ≤</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="number-pad"
                  placeholder="5"
                  placeholderTextColor="#94A3B8"
                  value={thresholdText}
                  onChangeText={setThresholdText}
                />
              </View>
            </View>

            {errorMessage ? (
              <Text style={styles.errorText}>{errorMessage}</Text>
            ) : null}

            <Pressable
              style={[styles.saveBtn, submitting && styles.saveBtnDisabled]}
              disabled={submitting}
              onPress={handleSubmit}
            >
              <Text style={styles.saveBtnText}>
                {submitting ? 'Saving to SQLite…' : 'Save Product Offline'}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      <BarcodeScannerModal
        visible={scannerOpen}
        title="Scan Product Barcode"
        subtitle="Scan barcode to attach to this new item"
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
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    maxHeight: '90%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: DARK_THEME.border,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: DARK_THEME.textPrimary,
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  closeText: {
    fontWeight: '700',
    color: DARK_THEME.textPrimary,
    fontSize: 13,
  },
  formBody: {
    padding: 16,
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
    fontSize: 12,
    fontWeight: '800',
    color: DARK_THEME.textSecondary,
    textTransform: 'uppercase',
  },
  input: {
    borderWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    fontWeight: '600',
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
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: 'center',
    minHeight: 46,
  },
  scanBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  chipRow: {
    gap: 6,
    paddingBottom: 4,
  },
  chip: {
    paddingHorizontal: 11,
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
    fontWeight: '700',
    color: DARK_THEME.textSecondary,
  },
  chipTextActive: {
    color: DARK_THEME.textPrimary,
  },
  errorText: {
    color: DARK_THEME.dangerText,
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    minHeight: 52,
    borderRadius: 12,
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
    fontSize: 16,
    fontWeight: '800',
  },
});
