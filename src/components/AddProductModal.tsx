import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { CreateProductInput, UpdateProductMetadataInput } from '../services';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { Product } from '../types/models';
import { hapticError, hapticSelect } from '../utils/haptics';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { BottomSheet, SheetDivider, SheetPrimaryButton } from './BottomSheet';
import { ConfirmSheet } from './ConfirmSheet';
import { FadeSlideIn, ShakeView } from './Motion';

export interface EditProductPayload {
  productId: string;
  metadata: UpdateProductMetadataInput;
  stockDelta: number;
}

export interface AddProductModalProps {
  visible: boolean;
  existingCategories: readonly string[];
  /** Pass a product to open in "Edit Item" mode; omit or pass null for "Add Item" mode. */
  editingProduct?: Product | null;
  onClose: () => void;
  onCreateProduct: (input: CreateProductInput) => Promise<void>;
  onUpdateProduct?: (payload: EditProductPayload) => Promise<void>;
  onDeleteProduct?: (product: Product) => Promise<void>;
}

const DEFAULT_CATEGORIES = [
  'Beverages',
  'Canned Goods',
  'Cooking Essentials',
  'Household & Care',
  'Instant Noodles',
  'Snacks',
] as const;

const NEW_CATEGORY_SENTINEL = '__NEW_CATEGORY__';

export function AddProductModal(props: AddProductModalProps) {
  if (!props.visible) {
    return null;
  }
  return (
    <AddProductSheetInner
      key={props.editingProduct?.id ?? 'new-product'}
      {...props}
    />
  );
}

function AddProductSheetInner({
  existingCategories,
  editingProduct = null,
  onClose,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
}: AddProductModalProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const isEditing = editingProduct !== null;

  const [name, setName] = useState(() => editingProduct?.name ?? '');
  const [barcode, setBarcode] = useState(() => editingProduct?.barcode ?? '');
  const [category, setCategory] = useState(
    () => editingProduct?.category ?? 'Beverages'
  );
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [customCategoryMode, setCustomCategoryMode] = useState(false);
  const [customCategoryText, setCustomCategoryText] = useState('');
  const [unitPriceText, setUnitPriceText] = useState(() =>
    editingProduct ? String(editingProduct.unit_price) : ''
  );
  const [costPriceText, setCostPriceText] = useState(() =>
    editingProduct ? String(editingProduct.cost_price) : ''
  );
  const [stockText, setStockText] = useState(() =>
    editingProduct ? String(editingProduct.current_stock) : '12'
  );
  const [thresholdText, setThresholdText] = useState(() =>
    editingProduct ? String(editingProduct.low_stock_threshold) : '5'
  );
  const [scannerOpen, setScannerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView> | null>(
    null
  );
  const fieldPositionsRef = useRef<Record<string, number>>({});

  const nameRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const barcodeRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const sellPriceRef = useRef<React.ComponentRef<typeof TextInput> | null>(
    null
  );
  const buyCostRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const stockRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const thresholdRef = useRef<React.ComponentRef<typeof TextInput> | null>(
    null
  );

  const categoryChoices = useMemo(() => {
    const merged = new Set<string>([
      ...DEFAULT_CATEGORIES,
      ...existingCategories,
    ]);
    if (editingProduct?.category) {
      merged.add(editingProduct.category);
    }
    return Array.from(merged).sort((a, b) => a.localeCompare(b));
  }, [editingProduct, existingCategories]);

  const registerFieldY = (key: string, y: number) => {
    fieldPositionsRef.current[key] = y;
  };

  const scrollToField = (key: string) => {
    const y = fieldPositionsRef.current[key];
    if (y === undefined) return;
    const targetY = Math.max(0, y - 10);
    scrollViewRef.current?.scrollTo({ y: targetY, animated: true });
    setTimeout(() => {
      scrollViewRef.current?.scrollTo({ y: targetY, animated: true });
    }, 140);
  };

  const fail = (msg: string) => {
    hapticError();
    setShakeKey((k) => k + 1);
    setErrorMessage(msg);
  };

  const handleSubmit = async () => {
    Keyboard.dismiss();
    const trimmedName = name.trim();
    const resolvedCategory = customCategoryMode
      ? customCategoryText.trim() || 'General'
      : category.trim() || 'General';
    const unitPrice = Number.parseFloat(unitPriceText);
    const costPrice =
      costPriceText.trim().length > 0
        ? Number.parseFloat(costPriceText)
        : unitPrice;
    const parsedStock = Number.parseInt(stockText || '0', 10);
    const lowStockThreshold = Number.parseInt(thresholdText || '5', 10);

    if (!trimmedName) {
      fail('Enter an item name.');
      return;
    }
    if (customCategoryMode && !customCategoryText.trim()) {
      fail('Enter a category name.');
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
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      fail('Stock must be 0 or more.');
      return;
    }
    if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0) {
      fail('Low alert must be 0 or more.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      if (isEditing && editingProduct && onUpdateProduct) {
        const stockDelta = parsedStock - editingProduct.current_stock;
        await onUpdateProduct({
          productId: editingProduct.id,
          metadata: {
            name: trimmedName,
            barcode: barcode.trim() || null,
            category: resolvedCategory,
            unitPrice,
            costPrice,
            lowStockThreshold,
          },
          stockDelta,
        });
      } else {
        await onCreateProduct({
          name: trimmedName,
          barcode: barcode.trim() || null,
          category: resolvedCategory,
          unitPrice,
          costPrice,
          initialStock: parsedStock,
          lowStockThreshold,
        });
      }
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

  const handleConfirmDelete = async () => {
    if (!editingProduct || !onDeleteProduct || deleting) return;
    setDeleting(true);
    setErrorMessage(null);
    try {
      await onDeleteProduct(editingProduct);
      setConfirmDeleteOpen(false);
      onClose();
    } catch (err) {
      setConfirmDeleteOpen(false);
      fail(err instanceof Error ? err.message : 'Could not delete item.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <BottomSheet
        visible
        title={isEditing ? 'Edit Item' : 'Add Item'}
        dismissible={!submitting && !deleting}
        onClose={onClose}
        scrollViewRef={scrollViewRef}
        footer={
          <SheetPrimaryButton
            label={isEditing ? 'Save Changes' : 'Save Item'}
            loading={submitting}
            disabled={deleting}
            onPress={() => {
              handleSubmit().catch(() => {});
            }}
          />
        }
      >
        <Pressable onPress={Keyboard.dismiss} accessible={false}>
          <ShakeView shakeKey={shakeKey} style={styles.formBody}>
            {/* Item Name */}
            <View
              style={styles.field}
              onLayout={(e) => registerFieldY('name', e.nativeEvent.layout.y)}
            >
              <Text style={styles.label}>Item Name</Text>
              <TextInput
                ref={nameRef}
                style={styles.input}
                placeholder="e.g. Bear Brand 33g"
                placeholderTextColor={theme.textMuted}
                value={name}
                returnKeyType="next"
                blurOnSubmit={false}
                onFocus={() => scrollToField('name')}
                onSubmitEditing={() => barcodeRef.current?.focus()}
                onChangeText={(v) => {
                  setName(v);
                  setErrorMessage(null);
                }}
              />
            </View>

            {/* Barcode with inline scanner icon */}
            <View
              style={styles.field}
              onLayout={(e) =>
                registerFieldY('barcode', e.nativeEvent.layout.y)
              }
            >
              <Text style={styles.label}>Barcode (optional)</Text>
              <View style={styles.inlineInputBox}>
                <TextInput
                  ref={barcodeRef}
                  style={styles.inlineTextInput}
                  placeholder="Scan or enter code"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="number-pad"
                  returnKeyType="next"
                  blurOnSubmit={false}
                  value={barcode}
                  onFocus={() => scrollToField('barcode')}
                  onSubmitEditing={() => sellPriceRef.current?.focus()}
                  onChangeText={(v) => {
                    setBarcode(v);
                    setErrorMessage(null);
                  }}
                />
                <Pressable
                  style={({ pressed }) => [
                    styles.inlineScanBtn,
                    pressed && styles.inlineScanBtnPressed,
                  ]}
                  onPress={() => {
                    hapticSelect();
                    Keyboard.dismiss();
                    setScannerOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Scan barcode"
                >
                  <MaterialCommunityIcons
                    name="barcode-scan"
                    size={20}
                    color={theme.sheetAccent}
                  />
                </Pressable>
              </View>
            </View>

            {/* Full-width Category Dropdown (matches POS) */}
            <View
              style={styles.field}
              onLayout={(e) =>
                registerFieldY('category', e.nativeEvent.layout.y)
              }
            >
              <Text style={styles.label}>Category</Text>
              <Pressable
                style={({ pressed }) => [
                  styles.dropdownTrigger,
                  pressed && styles.dropdownTriggerPressed,
                ]}
                onPress={() => {
                  hapticSelect();
                  Keyboard.dismiss();
                  setCategoryMenuOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Category, ${customCategoryMode ? 'New Category' : category}`}
              >
                <Text style={styles.dropdownTriggerText} numberOfLines={1}>
                  {customCategoryMode
                    ? customCategoryText.trim() || 'New Category'
                    : category}
                </Text>
                <MaterialCommunityIcons
                  name={categoryMenuOpen ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={theme.textSecondary}
                />
              </Pressable>

              {customCategoryMode ? (
                <FadeSlideIn offsetY={-4} duration={150}>
                  <TextInput
                    style={styles.input}
                    placeholder="Enter new category"
                    placeholderTextColor={theme.textMuted}
                    value={customCategoryText}
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onFocus={() => scrollToField('category')}
                    onSubmitEditing={() => sellPriceRef.current?.focus()}
                    onChangeText={(v) => {
                      setCustomCategoryText(v);
                      setErrorMessage(null);
                    }}
                    autoFocus
                  />
                </FadeSlideIn>
              ) : null}
            </View>

            {/* Sell Price (₱) & Buy Cost (₱) */}
            <View
              style={styles.twoCol}
              onLayout={(e) => registerFieldY('prices', e.nativeEvent.layout.y)}
            >
              <View style={styles.colField}>
                <Text style={styles.label}>Sell Price (₱)</Text>
                <TextInput
                  ref={sellPriceRef}
                  style={styles.numericInput}
                  keyboardType="decimal-pad"
                  returnKeyType="next"
                  blurOnSubmit={false}
                  placeholder="15.00"
                  placeholderTextColor={theme.textMuted}
                  value={unitPriceText}
                  onFocus={() => scrollToField('prices')}
                  onSubmitEditing={() => buyCostRef.current?.focus()}
                  onChangeText={(v) => {
                    setUnitPriceText(v);
                    setErrorMessage(null);
                  }}
                />
              </View>
              <View style={styles.colField}>
                <Text style={styles.label}>Buy Cost (₱)</Text>
                <TextInput
                  ref={buyCostRef}
                  style={styles.numericInput}
                  keyboardType="decimal-pad"
                  returnKeyType="next"
                  blurOnSubmit={false}
                  placeholder="12.50"
                  placeholderTextColor={theme.textMuted}
                  value={costPriceText}
                  onFocus={() => scrollToField('prices')}
                  onSubmitEditing={() => stockRef.current?.focus()}
                  onChangeText={(v) => {
                    setCostPriceText(v);
                    setErrorMessage(null);
                  }}
                />
              </View>
            </View>

            {/* Start Stock / Stock & Low Alert */}
            <View
              style={styles.twoCol}
              onLayout={(e) => registerFieldY('stock', e.nativeEvent.layout.y)}
            >
              <View style={styles.colField}>
                <Text style={styles.label}>
                  {isEditing ? 'Stock' : 'Start Stock'}
                </Text>
                <TextInput
                  ref={stockRef}
                  style={styles.numericInput}
                  keyboardType="number-pad"
                  returnKeyType="next"
                  blurOnSubmit={false}
                  placeholder="12"
                  placeholderTextColor={theme.textMuted}
                  value={stockText}
                  onFocus={() => scrollToField('stock')}
                  onSubmitEditing={() => thresholdRef.current?.focus()}
                  onChangeText={(v) => {
                    setStockText(v.replace(/[^0-9]/g, ''));
                    setErrorMessage(null);
                  }}
                />
              </View>
              <View style={styles.colField}>
                <Text style={styles.label}>Low Alert</Text>
                <TextInput
                  ref={thresholdRef}
                  style={styles.numericInput}
                  keyboardType="number-pad"
                  returnKeyType="done"
                  placeholder="5"
                  placeholderTextColor={theme.textMuted}
                  value={thresholdText}
                  onFocus={() => scrollToField('stock')}
                  onSubmitEditing={() => {
                    Keyboard.dismiss();
                  }}
                  onChangeText={(v) => {
                    setThresholdText(v.replace(/[^0-9]/g, ''));
                    setErrorMessage(null);
                  }}
                />
              </View>
            </View>

            {errorMessage ? (
              <Text style={styles.errorText}>{errorMessage}</Text>
            ) : null}

            {isEditing && editingProduct && onDeleteProduct ? (
              <View style={styles.dangerSection}>
                <SheetDivider />
                <Pressable
                  style={({ pressed }) => [
                    styles.deleteActionBtn,
                    pressed && styles.deleteActionBtnPressed,
                    (submitting || deleting) && styles.deleteActionBtnDisabled,
                  ]}
                  disabled={submitting || deleting}
                  onPress={() => {
                    hapticSelect();
                    Keyboard.dismiss();
                    setConfirmDeleteOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${editingProduct.name}`}
                >
                  <MaterialCommunityIcons
                    name="trash-can-outline"
                    size={19}
                    color={theme.dangerText}
                  />
                  <Text style={styles.deleteActionText}>Delete Item</Text>
                </Pressable>
              </View>
            ) : null}
          </ShakeView>
        </Pressable>
      </BottomSheet>

      {/* Theme-aware Category Dropdown Menu */}
      <Modal
        visible={categoryMenuOpen}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setCategoryMenuOpen(false)}
      >
        <Pressable
          style={styles.menuBackdrop}
          onPress={() => setCategoryMenuOpen(false)}
          accessibilityLabel="Close category list"
        >
          <View style={styles.menuCard}>
            <ScrollView
              style={styles.menuScroll}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              {categoryChoices.map((cat) => {
                const active = !customCategoryMode && category === cat;
                return (
                  <View key={cat}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.menuRow,
                        pressed && styles.menuRowPressed,
                      ]}
                      onPress={() => {
                        hapticSelect();
                        setCustomCategoryMode(false);
                        setCategory(cat);
                        setErrorMessage(null);
                        setCategoryMenuOpen(false);
                      }}
                      accessibilityRole="menuitem"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[
                          styles.menuRowText,
                          active && styles.menuRowTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {cat}
                      </Text>
                      {active ? (
                        <MaterialCommunityIcons
                          name="check"
                          size={18}
                          color={theme.sheetAccent}
                        />
                      ) : null}
                    </Pressable>
                    <View style={styles.menuDivider} />
                  </View>
                );
              })}

              <Pressable
                key={NEW_CATEGORY_SENTINEL}
                style={({ pressed }) => [
                  styles.menuRow,
                  pressed && styles.menuRowPressed,
                ]}
                onPress={() => {
                  hapticSelect();
                  setCustomCategoryMode(true);
                  setErrorMessage(null);
                  setCategoryMenuOpen(false);
                }}
                accessibilityRole="menuitem"
              >
                <Text style={styles.menuRowAccent}>+ New Category</Text>
                {customCategoryMode ? (
                  <MaterialCommunityIcons
                    name="check"
                    size={18}
                    color={theme.sheetAccent}
                  />
                ) : null}
              </Pressable>
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      <BarcodeScannerModal
        visible={scannerOpen}
        title="Scan Barcode"
        onClose={() => setScannerOpen(false)}
        onBarcodeDetected={(code) => {
          setBarcode(code);
          setScannerOpen(false);
        }}
      />

      {isEditing && editingProduct && onDeleteProduct ? (
        <ConfirmSheet
          visible={confirmDeleteOpen}
          title="Delete Item"
          message={`Remove "${editingProduct.name}" from your stock list? Past sales history will be preserved.`}
          confirmLabel="Delete Item"
          destructive
          loading={deleting}
          onCancel={() => setConfirmDeleteOpen(false)}
          onConfirm={() => {
            handleConfirmDelete().catch(() => {});
          }}
        />
      ) : null}
    </>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    formBody: {
      gap: 12,
      paddingBottom: 6,
    },
    field: {
      gap: 5,
    },
    twoCol: {
      flexDirection: 'row',
      gap: 10,
    },
    colField: {
      flex: 1,
      gap: 5,
    },
    label: {
      fontSize: 12,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    input: {
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 11,
      minHeight: 46,
      fontSize: 15,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
      backgroundColor: theme.sheetInputBg,
    },
    numericInput: {
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 11,
      minHeight: 46,
      fontSize: 16,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
      backgroundColor: theme.sheetInputBg,
      fontVariant: ['tabular-nums'],
    },
    inlineInputBox: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 12,
      paddingLeft: 14,
      paddingRight: 4,
      minHeight: 46,
      backgroundColor: theme.sheetInputBg,
      gap: 6,
    },
    inlineTextInput: {
      flex: 1,
      paddingVertical: 10,
      fontSize: 15,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
    },
    inlineScanBtn: {
      width: 40,
      height: 40,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    inlineScanBtnPressed: {
      backgroundColor: theme.surfaceElevated,
    },
    dropdownTrigger: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderRadius: 12,
      paddingHorizontal: 14,
      minHeight: 46,
      backgroundColor: theme.sheetInputBg,
      gap: 10,
    },
    dropdownTriggerPressed: {
      opacity: 0.8,
    },
    dropdownTriggerText: {
      flex: 1,
      fontSize: 15,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
    },
    menuBackdrop: {
      flex: 1,
      backgroundColor: theme.sheetScrim,
      justifyContent: 'center',
      paddingHorizontal: 28,
    },
    menuCard: {
      backgroundColor: theme.sheetSurface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.sheetBorder,
      maxHeight: 360,
      overflow: 'hidden',
      elevation: theme.isDark ? 14 : 8,
      shadowColor: theme.isDark ? '#000000' : '#0F172A',
      shadowOpacity: theme.isDark ? 0.5 : 0.14,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
    },
    menuScroll: {
      flexGrow: 0,
    },
    menuRow: {
      minHeight: 48,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    menuRowPressed: {
      backgroundColor: theme.sheetInputBg,
    },
    menuRowText: {
      flex: 1,
      fontSize: 14.5,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
    },
    menuRowTextActive: {
      fontFamily: FONTS.bold,
      color: theme.sheetAccent,
    },
    menuRowAccent: {
      flex: 1,
      fontSize: 14.5,
      fontFamily: FONTS.semiBold,
      color: theme.sheetAccent,
    },
    menuDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.sheetDivider,
      marginHorizontal: 14,
    },
    errorText: {
      color: theme.dangerText,
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
    },
    dangerSection: {
      marginTop: 8,
      gap: 14,
    },
    deleteActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 46,
      borderRadius: 12,
      backgroundColor: theme.dangerBg,
      borderWidth: 1,
      borderColor: theme.dangerBorder,
      paddingHorizontal: 16,
    },
    deleteActionBtnPressed: {
      opacity: 0.78,
    },
    deleteActionBtnDisabled: {
      opacity: 0.45,
    },
    deleteActionText: {
      fontSize: 14,
      fontFamily: FONTS.bold,
      color: theme.dangerText,
    },
  });
}
