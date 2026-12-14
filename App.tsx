import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  Sora_400Regular,
  Sora_500Medium,
  Sora_600SemiBold,
  Sora_700Bold,
  Sora_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/sora';
import { NavigationBar } from 'expo-navigation-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  SQLiteProvider,
  useSQLiteContext,
  type SQLiteDatabase,
} from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Platform,
  Pressable,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  FadeSlideIn,
  HeaderBar,
  OwnerLockGate,
  SpotlightProvider,
  SpotlightTarget,
  TabBar,
  useReducedMotion,
  useSpotlight,
  type AppTab,
} from './src/components';
import { DATABASE_NAME, initializeDatabase } from './src/db';
import {
  InventoryScreen,
  LedgerScreen,
  PosScreen,
  RestockScreen,
  SettingsScreen,
} from './src/screens';
import {
  getOwnerLockStatus,
  getSeenTutorials,
  listCachedRestockSuggestions,
  listProducts,
  markTutorialSeen,
  refreshDemandForecasts,
  verifyOwnerPin,
  type OwnerLockStatus,
  type TutorialSeenMap,
} from './src/services';
import {
  getBiometricCapabilityAsync,
  promptBiometricUnlockAsync,
  type BiometricCapability,
} from './src/services/biometricsBridge';
import {
  androidLiteRtBackend,
  scheduleBackgroundForecastAsync,
  triggerImmediateBackgroundForecastAsync,
} from './src/services/nativeLiteRtBridge';
import { PITCH_BLACK_THEME, type ThemeColors } from './src/theme/colors';
import { ThemeProvider, useAppTheme } from './src/theme/ThemeContext';
import { FONTS } from './src/theme/typography';
import { hapticSelect } from './src/utils/haptics';

SplashScreen.preventAutoHideAsync().catch(() => {});

async function handleInitDatabase(db: SQLiteDatabase): Promise<void> {
  await initializeDatabase(db);
}

const TOP_INSET =
  Platform.OS === 'android' ? (RNStatusBar.currentHeight ?? 24) : 44;

const PROTECTED_TABS: ReadonlySet<AppTab> = new Set([
  'restock',
  'ledger',
  'settings',
]);

const TAB_TITLES: Record<AppTab, string> = {
  pos: 'POS',
  inventory: 'Stock',
  restock: 'Restock',
  ledger: 'Sales',
  settings: 'Settings',
};

function TindaAppShell() {
  const db = useSQLiteContext();
  const { theme, isDark } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const { startTutorial } = useSpotlight();
  const styles = useMemo(() => createStyles(theme), [theme]);

  // Smooth 180ms crossfade when toggling Pitch Black Dark / Light theme
  const [themeFade] = useState(() => new Animated.Value(1));
  const prevDarkRef = useRef(isDark);
  useEffect(() => {
    if (prevDarkRef.current === isDark) return;
    prevDarkRef.current = isDark;
    if (reducedMotion) return;
    themeFade.setValue(0.84);
    Animated.timing(themeFade, {
      toValue: 1,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [isDark, reducedMotion, themeFade]);

  const [activeTab, setActiveTab] = useState<AppTab>('pos');
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [lockRefreshSignal, setLockRefreshSignal] = useState(0);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [restockAlertCount, setRestockAlertCount] = useState(0);
  const [restockRefreshNonce, setRestockRefreshNonce] = useState(0);
  const [restockRefreshing, setRestockRefreshing] = useState(false);
  const [openAddItemNonce, setOpenAddItemNonce] = useState(0);
  const [seenTutorials, setSeenTutorials] = useState<TutorialSeenMap>({});
  const [tutorialsLoaded, setTutorialsLoaded] = useState(false);
  const [pendingReplayTab, setPendingReplayTab] = useState<AppTab | null>(null);

  const [ownerLock, setOwnerLock] = useState<OwnerLockStatus>({
    enabled: false,
    biometricEnabled: false,
    pinLength: 4,
    updatedAt: null,
  });
  const [biometrics, setBiometrics] = useState<BiometricCapability>({
    hasHardware: false,
    isEnrolled: false,
    available: false,
    label: 'Biometrics',
  });
  const [ownerSessionUnlocked, setOwnerSessionUnlocked] = useState(false);

  // Schedule offline periodic Android WorkManager forecast refresh once on launch
  useEffect(() => {
    scheduleBackgroundForecastAsync(6).catch(() => {});
  }, []);

  // Re-lock Owner tabs automatically when app goes to background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        setOwnerSessionUnlocked(false);
      }
    });
    return () => {
      sub.remove();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getOwnerLockStatus(db), getBiometricCapabilityAsync()])
      .then(([status, bio]) => {
        if (!cancelled) {
          setOwnerLock(status);
          setBiometrics(bio);
        }
      })
      .catch((err) => {
        console.error('Failed to load owner lock status:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [db, lockRefreshSignal]);

  useEffect(() => {
    let cancelled = false;
    getSeenTutorials(db)
      .then((seen) => {
        if (!cancelled) {
          setSeenTutorials(seen);
          setTutorialsLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTutorialsLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [db]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [allItems, lowStockItems, cachedForecasts] = await Promise.all([
        listProducts(db),
        listProducts(db, { lowStockOnly: true }),
        listCachedRestockSuggestions(db),
      ]);

      let forecasts = cachedForecasts;
      if (allItems.length > 0 && forecasts.length === 0) {
        const fresh = await refreshDemandForecasts(db, {
          backend: androidLiteRtBackend,
        });
        forecasts = fresh.suggestions;
      } else if (allItems.length === 0) {
        forecasts = [];
      }

      if (!cancelled) {
        setLowStockCount(lowStockItems.length);
        setRestockAlertCount(
          forecasts.filter((f) => f.recommended_restock_qty > 0).length
        );
      }
    })().catch((err) => {
      console.error('Failed to refresh dashboard metrics:', err);
    });
    return () => {
      cancelled = true;
    };
  }, [db, refreshSignal]);

  const handleDataMutated = useCallback(() => {
    setRefreshSignal((prev) => prev + 1);
    triggerImmediateBackgroundForecastAsync().catch(() => {});
  }, []);

  const handleLockConfigChanged = useCallback(() => {
    setLockRefreshSignal((prev) => prev + 1);
    setOwnerSessionUnlocked(true);
  }, []);

  const handleLockNow = useCallback(() => {
    setOwnerSessionUnlocked(false);
  }, []);

  const handleVerifyPin = useCallback(
    (pin: string) => verifyOwnerPin(db, pin),
    [db]
  );

  const handleBiometricUnlock = useCallback(
    () => promptBiometricUnlockAsync(`Unlock ${TAB_TITLES[activeTab]}`),
    [activeTab]
  );

  const handleSelectTab = useCallback((tab: AppTab) => {
    setActiveTab(tab);
  }, []);

  const handleGoToAddItem = useCallback(() => {
    setActiveTab('inventory');
    setOpenAddItemNonce((n) => n + 1);
  }, []);

  const handleMarkTutorialSeen = useCallback(
    (screen: AppTab) => {
      markTutorialSeen(db, screen)
        .then((updated) => setSeenTutorials(updated))
        .catch(() => {});
    },
    [db]
  );

  const handleReplayGuide = useCallback(
    (targetTab?: AppTab) => {
      const resolvedTab = targetTab ?? activeTab;
      if (resolvedTab === activeTab) {
        startTutorial(resolvedTab, handleMarkTutorialSeen);
      } else {
        setPendingReplayTab(resolvedTab);
        setActiveTab(resolvedTab);
      }
    },
    [activeTab, handleMarkTutorialSeen, startTutorial]
  );

  const isLocked =
    ownerLock.enabled &&
    !ownerSessionUnlocked &&
    PROTECTED_TABS.has(activeTab);

  // Auto-show each screen's interactive spotlight guide once on first visit (or on manual replay)
  useEffect(() => {
    if (!tutorialsLoaded || isLocked) return;
    const isForcedReplay = pendingReplayTab === activeTab;
    if (!isForcedReplay && seenTutorials[activeTab]) return;

    const timer = setTimeout(
      () => {
        if (isForcedReplay) {
          setPendingReplayTab(null);
        }
        startTutorial(activeTab, handleMarkTutorialSeen);
      },
      isForcedReplay ? 320 : 420
    );

    return () => {
      clearTimeout(timer);
    };
  }, [
    activeTab,
    handleMarkTutorialSeen,
    isLocked,
    pendingReplayTab,
    seenTutorials,
    startTutorial,
    tutorialsLoaded,
  ]);

  const renderHeaderRightActions = () => {
    if (isLocked) {
      return null;
    }

    const helpBtn = (
      <Pressable
        style={({ pressed }) => [
          styles.headerIconBtn,
          pressed && styles.headerIconBtnPressed,
        ]}
        onPress={() => {
          hapticSelect();
          handleReplayGuide(activeTab);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${TAB_TITLES[activeTab]} guide`}
      >
        <MaterialCommunityIcons
          name="help-circle-outline"
          size={20}
          color={theme.textSecondary}
        />
      </Pressable>
    );

    if (activeTab === 'restock') {
      return (
        <>
          <SpotlightTarget id="restock-refresh">
            <Pressable
              style={({ pressed }) => [
                styles.headerIconBtn,
                pressed && styles.headerIconBtnPressed,
              ]}
              disabled={restockRefreshing}
              onPress={() => {
                hapticSelect();
                setRestockRefreshNonce((n) => n + 1);
              }}
              accessibilityRole="button"
              accessibilityLabel="Refresh restock"
            >
              {restockRefreshing ? (
                <ActivityIndicator size="small" color={theme.accentBright} />
              ) : (
                <MaterialCommunityIcons
                  name="refresh"
                  size={21}
                  color={theme.textPrimary}
                />
              )}
            </Pressable>
          </SpotlightTarget>
          {helpBtn}
        </>
      );
    }

    return helpBtn;
  };

  return (
    <Animated.View style={[styles.safeArea, { opacity: themeFade }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <NavigationBar style={isDark ? 'dark' : 'light'} />
      {activeTab !== 'pos' && activeTab !== 'inventory' ? (
        <HeaderBar
          title={TAB_TITLES[activeTab]}
          rightAction={renderHeaderRightActions()}
        />
      ) : null}

      <FadeSlideIn
        key={`${activeTab}-${isLocked ? 'locked' : 'open'}`}
        style={styles.body}
        offsetY={5}
        duration={180}
      >
        {isLocked ? (
          <OwnerLockGate
            screenLabel={TAB_TITLES[activeTab]}
            pinLength={ownerLock.pinLength}
            biometricAvailable={
              ownerLock.biometricEnabled && biometrics.available
            }
            biometricLabel={biometrics.label}
            onVerifyPin={handleVerifyPin}
            onBiometricUnlock={handleBiometricUnlock}
            onUnlocked={() => setOwnerSessionUnlocked(true)}
          />
        ) : activeTab === 'pos' ? (
          <PosScreen
            refreshSignal={refreshSignal}
            onDataMutated={handleDataMutated}
            onGoToAddItem={handleGoToAddItem}
            onOpenGuide={() => handleReplayGuide('pos')}
          />
        ) : activeTab === 'inventory' ? (
          <InventoryScreen
            refreshSignal={refreshSignal}
            openAddNonce={openAddItemNonce}
            onDataMutated={handleDataMutated}
            onOpenGuide={() => handleReplayGuide('inventory')}
          />
        ) : activeTab === 'restock' ? (
          <RestockScreen
            refreshSignal={refreshSignal}
            manualRefreshNonce={restockRefreshNonce}
            onRefreshingChange={setRestockRefreshing}
            onDataMutated={handleDataMutated}
            onGoToAddItem={handleGoToAddItem}
          />
        ) : activeTab === 'ledger' ? (
          <LedgerScreen
            refreshSignal={refreshSignal}
            onDataMutated={handleDataMutated}
            onGoToPos={() => setActiveTab('pos')}
            onGoToStock={() => setActiveTab('inventory')}
          />
        ) : (
          <SettingsScreen
            refreshSignal={refreshSignal}
            onDataMutated={handleDataMutated}
            onLockConfigChanged={handleLockConfigChanged}
            onLockNow={handleLockNow}
            onReplayGuide={handleReplayGuide}
          />
        )}
      </FadeSlideIn>

      <TabBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        lowStockCount={lowStockCount}
        restockAlertCount={restockAlertCount}
      />
    </Animated.View>
  );
}

function LoadingFallback() {
  return (
    <View style={staticStyles.loadingContainer}>
      <ActivityIndicator size="large" color={PITCH_BLACK_THEME.accent} />
      <Text style={staticStyles.loadingText}>Loading...</Text>
    </View>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Sora_400Regular,
    Sora_500Medium,
    Sora_600SemiBold,
    Sora_700Bold,
    Sora_800ExtraBold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return <View style={staticStyles.splashHold} />;
  }

  return (
    <Suspense fallback={<LoadingFallback />}>
      <SQLiteProvider
        databaseName={DATABASE_NAME}
        onInit={handleInitDatabase}
        useSuspense
      >
        <ThemeProvider>
          <SpotlightProvider>
            <TindaAppShell />
          </SpotlightProvider>
        </ThemeProvider>
      </SQLiteProvider>
    </Suspense>
  );
}

const staticStyles = StyleSheet.create({
  splashHold: {
    flex: 1,
    backgroundColor: PITCH_BLACK_THEME.background,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: PITCH_BLACK_THEME.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    fontFamily: FONTS.semiBold,
    color: PITCH_BLACK_THEME.accentBright,
  },
});

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.background,
      paddingTop: TOP_INSET,
    },
    body: {
      flex: 1,
      backgroundColor: theme.background,
    },
    headerIconBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: theme.isDark ? theme.surface : theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
    },
    headerIconBtnPressed: {
      backgroundColor: theme.surfaceElevated,
    },
  });
}
