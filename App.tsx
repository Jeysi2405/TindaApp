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
  TabBar,
  useReducedMotion,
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
  getTodaySalesSummary,
  listCachedRestockSuggestions,
  listProducts,
  refreshDemandForecasts,
  verifyOwnerPin,
  type DailySalesSummary,
  type OwnerLockStatus,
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
import { hapticMedium, hapticSelect } from './src/utils/haptics';

SplashScreen.preventAutoHideAsync().catch(() => {});

async function handleInitDatabase(db: SQLiteDatabase): Promise<void> {
  await initializeDatabase(db);
}

const TOP_INSET =
  Platform.OS === 'android' ? (RNStatusBar.currentHeight ?? 24) : 44;

const EMPTY_SUMMARY: DailySalesSummary = {
  salesCount: 0,
  totalRevenue: 0,
  estimatedProfit: 0,
  totalUnitsSold: 0,
};

const PROTECTED_TABS: ReadonlySet<AppTab> = new Set([
  'restock',
  'ledger',
  'settings',
]);

const TAB_TITLES: Record<AppTab, string> = {
  pos: 'Point of Sale',
  inventory: 'Stock',
  restock: 'Restock',
  ledger: 'Ledger',
  settings: 'Settings',
};

function TindaAppShell() {
  const db = useSQLiteContext();
  const { theme, isDark, toggleTheme } = useAppTheme();
  const reducedMotion = useReducedMotion();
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
  const [todaySummary, setTodaySummary] =
    useState<DailySalesSummary>(EMPTY_SUMMARY);
  const [inventoryFilterKey, setInventoryFilterKey] = useState(0);
  const [openInventoryLowStock, setOpenInventoryLowStock] = useState(false);
  const [restockRefreshNonce, setRestockRefreshNonce] = useState(0);
  const [restockRefreshing, setRestockRefreshing] = useState(false);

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
    (async () => {
      const [lowStockItems, summary, cachedForecasts] = await Promise.all([
        listProducts(db, { lowStockOnly: true }),
        getTodaySalesSummary(db),
        listCachedRestockSuggestions(db),
      ]);

      let forecasts = cachedForecasts;
      if (forecasts.length === 0) {
        const fresh = await refreshDemandForecasts(db, {
          backend: androidLiteRtBackend,
        });
        forecasts = fresh.suggestions;
      }

      if (!cancelled) {
        setLowStockCount(lowStockItems.length);
        setTodaySummary(summary);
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
    if (tab === 'inventory') {
      setOpenInventoryLowStock(false);
    }
    setActiveTab(tab);
  }, []);

  const handleJumpToLowStock = useCallback(() => {
    setOpenInventoryLowStock(true);
    setInventoryFilterKey((k) => k + 1);
    setActiveTab('inventory');
  }, []);

  const handleJumpToLedger = useCallback(() => {
    setActiveTab('ledger');
  }, []);

  const isLocked =
    ownerLock.enabled &&
    !ownerSessionUnlocked &&
    PROTECTED_TABS.has(activeTab);

  const renderHeaderRightActions = () => (
    <>
      {activeTab === 'restock' && !isLocked ? (
        <View style={styles.mlHeaderPill} accessibilityLabel="On-device ML enabled">
          <Text style={styles.mlHeaderPillText}>ML</Text>
        </View>
      ) : (
        <View style={styles.statusPill} accessibilityLabel="Offline ready">
          <View style={styles.statusDot} />
          <Text style={styles.statusText}>Offline</Text>
        </View>
      )}

      {/* Quick Pitch Black Dark / Light theme toggle in POS header */}
      {activeTab === 'pos' ? (
        <Pressable
          style={({ pressed }) => [
            styles.headerIconBtn,
            pressed && styles.headerIconBtnPressed,
          ]}
          onPress={() => {
            hapticSelect();
            toggleTheme();
          }}
          accessibilityRole="button"
          accessibilityLabel={
            isDark ? 'Switch to Light theme' : 'Switch to Pitch Black Dark theme'
          }
        >
          <MaterialCommunityIcons
            name={isDark ? 'weather-sunny' : 'weather-night'}
            size={20}
            color={isDark ? theme.brandAmber : theme.textPrimary}
          />
        </Pressable>
      ) : null}

      {lowStockCount > 0 && activeTab !== 'inventory' ? (
        <Pressable
          style={({ pressed }) => [
            styles.headerIconBtn,
            pressed && styles.headerIconBtnPressed,
          ]}
          onPress={() => {
            hapticSelect();
            handleJumpToLowStock();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${lowStockCount} low stock alerts`}
        >
          <MaterialCommunityIcons
            name="bell-outline"
            size={20}
            color={theme.textSecondary}
          />
          <View style={styles.alertDot} />
        </Pressable>
      ) : null}

      {activeTab === 'restock' && !isLocked ? (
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
          accessibilityLabel="Refresh restock list"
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
      ) : null}

      {ownerLock.enabled && ownerSessionUnlocked ? (
        <Pressable
          style={({ pressed }) => [
            styles.headerIconBtn,
            pressed && styles.headerIconBtnPressed,
          ]}
          onPress={() => {
            hapticMedium();
            handleLockNow();
          }}
          accessibilityRole="button"
          accessibilityLabel="Lock owner tabs"
        >
          <MaterialCommunityIcons
            name="lock-outline"
            size={20}
            color={theme.accentBright}
          />
        </Pressable>
      ) : null}
    </>
  );

  return (
    <Animated.View style={[styles.safeArea, { opacity: themeFade }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <NavigationBar style={isDark ? 'dark' : 'light'} />
      <HeaderBar
        screenTitle={activeTab === 'pos' ? 'Point of Sale' : undefined}
        sectionTitle={activeTab === 'pos' ? undefined : TAB_TITLES[activeTab]}
        rightAction={renderHeaderRightActions()}
      />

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
            todaySummary={todaySummary}
            lowStockCount={lowStockCount}
            onDataMutated={handleDataMutated}
            onPressLowStock={handleJumpToLowStock}
            onPressSalesSummary={handleJumpToLedger}
          />
        ) : activeTab === 'inventory' ? (
          <InventoryScreen
            key={`inv-${inventoryFilterKey}`}
            refreshSignal={refreshSignal}
            initialLowStockOnly={openInventoryLowStock}
            onDataMutated={handleDataMutated}
          />
        ) : activeTab === 'restock' ? (
          <RestockScreen
            refreshSignal={refreshSignal}
            manualRefreshNonce={restockRefreshNonce}
            onRefreshingChange={setRestockRefreshing}
            onDataMutated={handleDataMutated}
          />
        ) : activeTab === 'ledger' ? (
          <LedgerScreen refreshSignal={refreshSignal} />
        ) : (
          <SettingsScreen
            refreshSignal={refreshSignal}
            onDataMutated={handleDataMutated}
            onLockConfigChanged={handleLockConfigChanged}
            onLockNow={handleLockNow}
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
          <TindaAppShell />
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
      backgroundColor: theme.isDark ? theme.surfaceSubtle : theme.surface,
      paddingTop: TOP_INSET,
    },
    body: {
      flex: 1,
      backgroundColor: theme.background,
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: theme.isDark ? theme.surface : theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 999,
    },
    statusDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.accent,
    },
    statusText: {
      fontSize: 11,
      fontFamily: FONTS.semiBold,
      color: theme.textSecondary,
    },
    mlHeaderPill: {
      backgroundColor: theme.mlBg,
      borderWidth: 1,
      borderColor: theme.mlBorder,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
    },
    mlHeaderPillText: {
      fontSize: 10.5,
      fontFamily: FONTS.extraBold,
      color: theme.mlText,
      letterSpacing: 0.6,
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
    alertDot: {
      position: 'absolute',
      top: 8,
      right: 9,
      width: 7,
      height: 7,
      borderRadius: 3.5,
      backgroundColor: theme.dangerSolid,
      borderWidth: 1.5,
      borderColor: theme.isDark ? theme.surface : theme.surfaceSubtle,
    },
  });
}
