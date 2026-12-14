import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { TutorialScreenKey } from '../services/tutorialService';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { hapticSelect, hapticSuccess } from '../utils/haptics';
import { ScalePressable, useReducedMotion } from './Motion';

export interface SpotlightStepDef {
  id: string;
  targetId: string;
  title: string;
  description: string;
  fallbackTargetId?: string;
  fallbackTitle?: string;
  fallbackDescription?: string;
  padding?: number;
  borderRadius?: number;
}

export interface SpotlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ResolvedSpotlightStep {
  id: string;
  targetId: string;
  title: string;
  description: string;
  rect: SpotlightRect;
  padding: number;
  borderRadius: number;
}

export const SCREEN_TUTORIAL_STEPS: Record<
  TutorialScreenKey,
  readonly SpotlightStepDef[]
> = {
  pos: [
    {
      id: 'pos-category',
      targetId: 'pos-category',
      title: 'Filter Categories',
      description: 'Filter items by category.',
      padding: 6,
      borderRadius: 14,
    },
    {
      id: 'pos-search',
      targetId: 'pos-search',
      title: 'Search & Scan',
      description: 'Search items or scan a barcode.',
      padding: 6,
      borderRadius: 24,
    },
    {
      id: 'pos-items',
      targetId: 'pos-first-card',
      title: 'Tap to Add',
      description: 'Tap an item to add it to the cart.',
      fallbackTargetId: 'pos-empty-add',
      fallbackTitle: 'Add Your First Item',
      fallbackDescription: 'Tap here to add products to your store.',
      padding: 6,
      borderRadius: 16,
    },
    {
      id: 'pos-cart',
      targetId: 'pos-cart-bar',
      title: 'Cart Summary',
      description: 'Review cart and check out.',
      padding: 6,
      borderRadius: 18,
    },
  ],
  inventory: [
    {
      id: 'stock-add',
      targetId: 'stock-add',
      title: 'Add Item',
      description: 'Add a new product to your store.',
      padding: 6,
      borderRadius: 20,
    },
    {
      id: 'stock-summary',
      targetId: 'stock-summary',
      title: 'Stock Health',
      description: 'Check stock health and filter low items.',
      padding: 6,
      borderRadius: 16,
    },
    {
      id: 'stock-search',
      targetId: 'stock-search',
      title: 'Search & Scan',
      description: 'Find or scan an item quickly.',
      padding: 6,
      borderRadius: 24,
    },
    {
      id: 'stock-card',
      targetId: 'stock-first-card',
      title: 'Edit or Delete',
      description: 'Tap any item to edit stock or delete.',
      padding: 6,
      borderRadius: 16,
    },
  ],
  restock: [
    {
      id: 'restock-summary',
      targetId: 'restock-summary',
      title: 'Restock Summary',
      description: 'See how many items to buy and total cost.',
      padding: 6,
      borderRadius: 16,
    },
    {
      id: 'restock-tabs',
      targetId: 'restock-tabs',
      title: 'Switch Views',
      description: 'Switch between urgent items and all stock.',
      padding: 6,
      borderRadius: 14,
    },
    {
      id: 'restock-refresh',
      targetId: 'restock-refresh',
      title: 'Refresh Tips',
      description: 'Update restock suggestions anytime.',
      padding: 6,
      borderRadius: 22,
    },
    {
      id: 'restock-action',
      targetId: 'restock-action',
      title: 'Mark Restocked',
      description: 'Tap to mark an item restocked.',
      fallbackTargetId: 'restock-empty-add',
      fallbackTitle: 'Add Items First',
      fallbackDescription: 'Add products in Stock to get restock tips.',
      padding: 6,
      borderRadius: 22,
    },
  ],
  ledger: [
    {
      id: 'sales-summary',
      targetId: 'sales-summary',
      title: "Today's Summary",
      description: "Track today's total sales and profit.",
      padding: 6,
      borderRadius: 16,
    },
    {
      id: 'sales-tabs',
      targetId: 'sales-tabs',
      title: 'Sales & History',
      description: 'View receipts or stock changes.',
      padding: 6,
      borderRadius: 14,
    },
    {
      id: 'sales-row',
      targetId: 'sales-first-row',
      title: 'Sale Receipts',
      description: 'Tap a sale to view receipt or cancel.',
      fallbackTargetId: 'sales-empty-cta',
      fallbackTitle: 'Record Your First Sale',
      fallbackDescription: 'Complete a sale in POS to see receipts here.',
      padding: 6,
      borderRadius: 16,
    },
  ],
  settings: [
    {
      id: 'settings-theme',
      targetId: 'settings-theme',
      title: 'Theme',
      description: 'Switch between Dark and Light mode.',
      padding: 6,
      borderRadius: 14,
    },
    {
      id: 'settings-lock',
      targetId: 'settings-lock',
      title: 'App Lock',
      description: 'Protect your store with a PIN.',
      padding: 6,
      borderRadius: 14,
    },
    {
      id: 'settings-backup',
      targetId: 'settings-backup',
      title: 'Backup',
      description: 'Save a copy of your data to your phone.',
      padding: 6,
      borderRadius: 14,
    },
    {
      id: 'settings-update',
      targetId: 'settings-update',
      title: 'Check Update',
      description: 'Check for the latest Tinda App version.',
      padding: 6,
      borderRadius: 14,
    },
  ],
};

type MeasurableNode = React.ComponentRef<typeof View>;

interface SpotlightContextValue {
  registerTarget: (id: string, node: MeasurableNode | null) => void;
  startTutorial: (
    screen: TutorialScreenKey,
    onFinish?: (screen: TutorialScreenKey) => void
  ) => void;
  isActive: boolean;
}

const SpotlightContext = createContext<SpotlightContextValue>({
  registerTarget: () => {},
  startTutorial: () => {},
  isActive: false,
});

export function useSpotlight(): SpotlightContextValue {
  return useContext(SpotlightContext);
}

/**
 * Wraps any UI element to make it discoverable by the Spotlight coachmark overlay.
 * Uses `collapsable={false}` so Android never flattens away the view before measuring.
 */
export function SpotlightTarget({
  id,
  style,
  children,
}: {
  id: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const { registerTarget } = useSpotlight();
  const nodeRef = useRef<MeasurableNode | null>(null);

  useEffect(() => {
    registerTarget(id, nodeRef.current);
    return () => {
      registerTarget(id, null);
    };
  }, [id, registerTarget]);

  const handleRef = useCallback(
    (node: MeasurableNode | null) => {
      nodeRef.current = node;
      registerTarget(id, node);
    },
    [id, registerTarget]
  );

  return (
    <View ref={handleRef} collapsable={false} style={style}>
      {children}
    </View>
  );
}

function measureNodeInWindow(
  node: MeasurableNode | null
): Promise<SpotlightRect | null> {
  return new Promise((resolve) => {
    if (!node || typeof node.measureInWindow !== 'function') {
      resolve(null);
      return;
    }
    try {
      node.measureInWindow(
        (x: number, y: number, width: number, height: number) => {
          if (
            Number.isFinite(x) &&
            Number.isFinite(y) &&
            Number.isFinite(width) &&
            Number.isFinite(height) &&
            width > 2 &&
            height > 2
          ) {
            resolve({ x, y, width, height });
          } else {
            resolve(null);
          }
        }
      );
    } catch {
      resolve(null);
    }
  });
}

const TOP_SAFE_MARGIN =
  Platform.OS === 'android' ? (RNStatusBar.currentHeight ?? 24) + 12 : 52;
const BOTTOM_SAFE_MARGIN = Platform.OS === 'ios' ? 36 : 28;
const SCRIM_COLOR = 'rgba(0, 0, 0, 0.72)';

interface ActiveSession {
  screen: TutorialScreenKey;
  steps: ResolvedSpotlightStep[];
  index: number;
  onFinish?: (screen: TutorialScreenKey) => void;
}

export function SpotlightProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { theme } = useAppTheme();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const targetsRef = useRef<Map<string, MeasurableNode>>(new Map());
  const overlayRootRef = useRef<MeasurableNode | null>(null);
  const startSeqRef = useRef(0);

  const [session, setSession] = useState<ActiveSession | null>(null);
  const [overlayOrigin, setOverlayOrigin] = useState({ x: 0, y: 0 });
  const [tooltipHeight, setTooltipHeight] = useState(156);

  const [fadeAnim] = useState(() => new Animated.Value(0));
  const [cardAnim] = useState(() => new Animated.Value(0));

  const registerTarget = useCallback(
    (id: string, node: MeasurableNode | null) => {
      if (node) {
        targetsRef.current.set(id, node);
      } else {
        targetsRef.current.delete(id);
      }
    },
    []
  );

  const resolveStepsForScreen = useCallback(
    async (screen: TutorialScreenKey): Promise<ResolvedSpotlightStep[]> => {
      const defs = SCREEN_TUTORIAL_STEPS[screen] ?? [];
      const resolved: ResolvedSpotlightStep[] = [];
      const usedTargetIds = new Set<string>();

      for (const def of defs) {
        const primaryNode = targetsRef.current.get(def.targetId) ?? null;
        const primaryRect = await measureNodeInWindow(primaryNode);

        if (
          primaryRect &&
          primaryRect.y + primaryRect.height > 0 &&
          primaryRect.y < screenH - 12
        ) {
          usedTargetIds.add(def.targetId);
          resolved.push({
            id: def.id,
            targetId: def.targetId,
            title: def.title,
            description: def.description,
            rect: primaryRect,
            padding: def.padding ?? 6,
            borderRadius: def.borderRadius ?? 14,
          });
          continue;
        }

        if (
          def.fallbackTargetId &&
          !usedTargetIds.has(def.fallbackTargetId)
        ) {
          const fallbackNode =
            targetsRef.current.get(def.fallbackTargetId) ?? null;
          const fallbackRect = await measureNodeInWindow(fallbackNode);
          if (
            fallbackRect &&
            fallbackRect.y + fallbackRect.height > 0 &&
            fallbackRect.y < screenH - 12
          ) {
            usedTargetIds.add(def.fallbackTargetId);
            resolved.push({
              id: `${def.id}-fallback`,
              targetId: def.fallbackTargetId,
              title: def.fallbackTitle ?? def.title,
              description: def.fallbackDescription ?? def.description,
              rect: fallbackRect,
              padding: def.padding ?? 6,
              borderRadius: def.borderRadius ?? 14,
            });
          }
        }
      }

      return resolved;
    },
    [screenH]
  );

  const animateStepIn = useCallback(() => {
    if (reducedMotion) {
      cardAnim.setValue(1);
      return;
    }
    cardAnim.setValue(0);
    Animated.timing(cardAnim, {
      toValue: 1,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [cardAnim, reducedMotion]);

  const startTutorial = useCallback(
    (
      screen: TutorialScreenKey,
      onFinish?: (finishedScreen: TutorialScreenKey) => void
    ) => {
      const seq = ++startSeqRef.current;
      resolveStepsForScreen(screen)
        .then((steps) => {
          if (seq !== startSeqRef.current) return;
          if (steps.length === 0) {
            return;
          }
          setSession({ screen, steps, index: 0, onFinish });
          if (reducedMotion) {
            fadeAnim.setValue(1);
            cardAnim.setValue(1);
          } else {
            fadeAnim.setValue(0);
            cardAnim.setValue(0);
            Animated.parallel([
              Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 200,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
              }),
              Animated.timing(cardAnim, {
                toValue: 1,
                duration: 220,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
              }),
            ]).start();
          }
        })
        .catch(() => {});
    },
    [cardAnim, fadeAnim, reducedMotion, resolveStepsForScreen]
  );

  const finishSession = useCallback(
    (completed: boolean) => {
      if (!session) return;
      const current = session;
      if (completed) {
        hapticSuccess();
      } else {
        hapticSelect();
      }

      // Immediately persist the seen flag before exit animation so rapid tab switches
      // or app closes can never trigger the tutorial a second time.
      current.onFinish?.(current.screen);

      const closeNow = () => {
        setSession(null);
      };

      if (reducedMotion) {
        closeNow();
        return;
      }

      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 150,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(() => {
        closeNow();
      });
    },
    [fadeAnim, reducedMotion, session]
  );

  const goToIndex = useCallback(
    (nextIdx: number) => {
      if (!session) return;
      if (nextIdx < 0) return;
      if (nextIdx >= session.steps.length) {
        finishSession(true);
        return;
      }
      hapticSelect();
      const targetStep = session.steps[nextIdx];
      const node = targetsRef.current.get(targetStep.targetId) ?? null;
      measureNodeInWindow(node)
        .then((freshRect) => {
          setSession((prev) => {
            if (!prev) return null;
            const updatedSteps = freshRect
              ? prev.steps.map((s, idx) =>
                  idx === nextIdx ? { ...s, rect: freshRect } : s
                )
              : prev.steps;
            return { ...prev, steps: updatedSteps, index: nextIdx };
          });
          animateStepIn();
        })
        .catch(() => {
          setSession((prev) => (prev ? { ...prev, index: nextIdx } : null));
          animateStepIn();
        });
    },
    [animateStepIn, finishSession, session]
  );

  const handleOverlayLayout = useCallback(() => {
    measureNodeInWindow(overlayRootRef.current)
      .then((rect) => {
        if (rect) {
          setOverlayOrigin({ x: rect.x, y: rect.y });
        }
      })
      .catch(() => {});
  }, []);

  const handleTooltipLayout = useCallback((e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 40 && Math.abs(h - tooltipHeight) > 2) {
      setTooltipHeight(h);
    }
  }, [tooltipHeight]);

  const contextValue = useMemo<SpotlightContextValue>(
    () => ({
      registerTarget,
      startTutorial,
      isActive: session !== null,
    }),
    [registerTarget, session, startTutorial]
  );

  const currentStep = session ? session.steps[session.index] : null;
  const totalSteps = session ? session.steps.length : 0;
  const isFirst = (session?.index ?? 0) === 0;
  const isLast = session ? session.index === session.steps.length - 1 : true;

  // Compute local cutout rect relative to the Modal root (cancels any Android status-bar offset)
  const cutout = useMemo(() => {
    if (!currentStep) return null;
    const pad = currentStep.padding;
    const rawLeft = currentStep.rect.x - overlayOrigin.x - pad;
    const rawTop = currentStep.rect.y - overlayOrigin.y - pad;
    const left = Math.max(4, rawLeft);
    const top = Math.max(4, rawTop);
    const right = Math.min(
      screenW - 4,
      currentStep.rect.x - overlayOrigin.x + currentStep.rect.width + pad
    );
    const bottom = Math.min(
      screenH - 4,
      currentStep.rect.y - overlayOrigin.y + currentStep.rect.height + pad
    );
    return {
      left,
      top,
      width: Math.max(24, right - left),
      height: Math.max(24, bottom - top),
      right,
      bottom,
      radius: currentStep.borderRadius,
    };
  }, [currentStep, overlayOrigin.x, overlayOrigin.y, screenH, screenW]);

  // Anchor tooltip card automatically below or above the highlighted element
  const tooltipPlacement = useMemo(() => {
    if (!cutout) return null;
    const gap = 14;
    const spaceBelow = screenH - cutout.bottom - BOTTOM_SAFE_MARGIN;
    const spaceAbove = cutout.top - TOP_SAFE_MARGIN;
    const placeBelow =
      spaceBelow >= tooltipHeight + gap || spaceBelow >= spaceAbove;

    const top = placeBelow
      ? Math.min(
          screenH - BOTTOM_SAFE_MARGIN - tooltipHeight,
          cutout.bottom + gap
        )
      : Math.max(TOP_SAFE_MARGIN, cutout.top - tooltipHeight - gap);

    const targetCenterX = cutout.left + cutout.width / 2;
    const caretLeft = Math.max(
      26,
      Math.min(screenW - 16 * 2 - 26, targetCenterX - 16 - 6)
    );

    return { top, placeBelow, caretLeft };
  }, [cutout, screenH, screenW, tooltipHeight]);

  const cardScale = cardAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1],
  });
  const cardTranslateY = cardAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [tooltipPlacement?.placeBelow ? 8 : -8, 0],
  });

  return (
    <SpotlightContext.Provider value={contextValue}>
      {children}

      {session && currentStep && cutout && tooltipPlacement ? (
        <Modal
          visible
          transparent
          statusBarTranslucent
          navigationBarTranslucent
          animationType="none"
          onRequestClose={() => finishSession(false)}
        >
          <Animated.View
            ref={overlayRootRef}
            onLayout={handleOverlayLayout}
            style={[styles.overlayRoot, { opacity: fadeAnim }]}
          >
            {/* 4-panel dimmed backdrop around the cutout */}
            <Pressable
              style={[styles.scrimPanel, { top: 0, left: 0, right: 0, height: cutout.top }]}
              onPress={() => goToIndex(session.index + 1)}
              accessibilityLabel="Next tutorial step"
            />
            <Pressable
              style={[
                styles.scrimPanel,
                {
                  top: cutout.bottom,
                  left: 0,
                  right: 0,
                  bottom: 0,
                },
              ]}
              onPress={() => goToIndex(session.index + 1)}
              accessibilityLabel="Next tutorial step"
            />
            <Pressable
              style={[
                styles.scrimPanel,
                {
                  top: cutout.top,
                  left: 0,
                  width: cutout.left,
                  height: cutout.height,
                },
              ]}
              onPress={() => goToIndex(session.index + 1)}
              accessibilityLabel="Next tutorial step"
            />
            <Pressable
              style={[
                styles.scrimPanel,
                {
                  top: cutout.top,
                  left: cutout.right,
                  right: 0,
                  height: cutout.height,
                },
              ]}
              onPress={() => goToIndex(session.index + 1)}
              accessibilityLabel="Next tutorial step"
            />

            {/* Highlight ring & soft emerald glow around target */}
            <View
              pointerEvents="none"
              style={[
                styles.highlightHalo,
                {
                  top: cutout.top - 3,
                  left: cutout.left - 3,
                  width: cutout.width + 6,
                  height: cutout.height + 6,
                  borderRadius: cutout.radius + 3,
                },
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.highlightRing,
                {
                  top: cutout.top,
                  left: cutout.left,
                  width: cutout.width,
                  height: cutout.height,
                  borderRadius: cutout.radius,
                },
              ]}
            />

            {/* Theme-aware anchored tooltip card */}
            <Animated.View
              onLayout={handleTooltipLayout}
              style={[
                styles.tooltipCard,
                {
                  top: tooltipPlacement.top,
                  opacity: cardAnim,
                  transform: [
                    { translateY: cardTranslateY },
                    { scale: cardScale },
                  ],
                },
              ]}
            >
              {/* Directional caret aligned to the highlighted element */}
              <View
                pointerEvents="none"
                style={[
                  styles.caret,
                  tooltipPlacement.placeBelow
                    ? styles.caretTop
                    : styles.caretBottom,
                  { left: tooltipPlacement.caretLeft },
                ]}
              />

              <View style={styles.tooltipHeader}>
                <View style={styles.stepPill}>
                  <Text style={styles.stepPillText}>
                    {session.index + 1} / {totalSteps}
                  </Text>
                </View>

                <Pressable
                  style={({ pressed }) => [
                    styles.skipBtn,
                    pressed && styles.skipBtnPressed,
                  ]}
                  onPress={() => finishSession(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Skip guide"
                >
                  <Text style={styles.skipText}>Skip</Text>
                </Pressable>
              </View>

              <Text style={styles.tooltipTitle}>{currentStep.title}</Text>
              <Text style={styles.tooltipDesc}>{currentStep.description}</Text>

              <View style={styles.tooltipActions}>
                {!isFirst ? (
                  <Pressable
                    style={({ pressed }) => [
                      styles.backBtn,
                      pressed && styles.backBtnPressed,
                    ]}
                    onPress={() => goToIndex(session.index - 1)}
                    accessibilityRole="button"
                    accessibilityLabel="Previous step"
                  >
                    <Text style={styles.backBtnText}>Back</Text>
                  </Pressable>
                ) : (
                  <View />
                )}

                <ScalePressable
                  scaleTo={0.96}
                  haptic="tap"
                  contentStyle={styles.nextBtn}
                  onPress={() => goToIndex(session.index + 1)}
                  accessibilityRole="button"
                  accessibilityLabel={isLast ? 'Finish guide' : 'Next step'}
                >
                  <Text style={styles.nextBtnText}>
                    {isLast ? 'Done' : 'Next'}
                  </Text>
                </ScalePressable>
              </View>
            </Animated.View>
          </Animated.View>
        </Modal>
      ) : null}
    </SpotlightContext.Provider>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    overlayRoot: {
      flex: 1,
      position: 'relative',
    },
    scrimPanel: {
      position: 'absolute',
      backgroundColor: SCRIM_COLOR,
    },
    highlightHalo: {
      position: 'absolute',
      borderWidth: 3,
      borderColor: theme.isDark
        ? 'rgba(16, 185, 129, 0.28)'
        : 'rgba(5, 150, 105, 0.24)',
    },
    highlightRing: {
      position: 'absolute',
      borderWidth: 2,
      borderColor: theme.sheetAccent,
    },
    tooltipCard: {
      position: 'absolute',
      left: 16,
      right: 16,
      backgroundColor: theme.sheetSurface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.sheetBorder,
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 6,
      elevation: 14,
      shadowColor: '#000000',
      shadowOpacity: theme.isDark ? 0.55 : 0.18,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
    },
    caret: {
      position: 'absolute',
      width: 12,
      height: 12,
      backgroundColor: theme.sheetSurface,
      borderColor: theme.sheetBorder,
      transform: [{ rotate: '45deg' }],
    },
    caretTop: {
      top: -6,
      borderTopWidth: 1,
      borderLeftWidth: 1,
    },
    caretBottom: {
      bottom: -6,
      borderBottomWidth: 1,
      borderRightWidth: 1,
    },
    tooltipHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 2,
    },
    stepPill: {
      backgroundColor: theme.accentTranslucent,
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
    },
    stepPillText: {
      fontSize: 11,
      fontFamily: FONTS.bold,
      color: theme.sheetAccent,
      fontVariant: ['tabular-nums'],
    },
    skipBtn: {
      minHeight: 30,
      paddingHorizontal: 8,
      justifyContent: 'center',
      borderRadius: 8,
    },
    skipBtnPressed: {
      backgroundColor: theme.sheetInputBg,
    },
    skipText: {
      fontSize: 13,
      fontFamily: FONTS.semiBold,
      color: theme.textSecondary,
    },
    tooltipTitle: {
      fontSize: 16,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
      letterSpacing: -0.2,
    },
    tooltipDesc: {
      fontSize: 13.5,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
      lineHeight: 19,
    },
    tooltipActions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 8,
      gap: 10,
    },
    backBtn: {
      minHeight: 38,
      paddingHorizontal: 14,
      borderRadius: 11,
      backgroundColor: theme.sheetInputBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backBtnPressed: {
      opacity: 0.78,
    },
    backBtnText: {
      fontSize: 13.5,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
    },
    nextBtn: {
      minHeight: 38,
      minWidth: 88,
      paddingHorizontal: 18,
      borderRadius: 11,
      backgroundColor: theme.sheetAccent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    nextBtnText: {
      fontSize: 13.5,
      fontFamily: FONTS.bold,
      color: '#FFFFFF',
    },
  });
}
