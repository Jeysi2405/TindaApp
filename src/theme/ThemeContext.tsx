import { NavigationBar } from 'expo-navigation-bar';
import { useSQLiteContext } from 'expo-sqlite';
import * as SystemUI from 'expo-system-ui';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Platform } from 'react-native';
import {
  getSavedThemeMode,
  saveThemeMode,
} from '../services/themePreferenceService';
import {
  getThemeColors,
  PITCH_BLACK_THEME,
  type ThemeColors,
  type ThemeMode,
} from './colors';

export interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  theme: ThemeColors;
  setThemeMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'dark',
  isDark: true,
  theme: PITCH_BLACK_THEME,
  setThemeMode: () => {},
  toggleTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const db = useSQLiteContext();
  const [mode, setMode] = useState<ThemeMode>('dark');

  useEffect(() => {
    let cancelled = false;
    getSavedThemeMode(db)
      .then((saved) => {
        if (!cancelled) {
          setMode(saved);
        }
      })
      .catch((err) => {
        console.error('Failed to load saved theme mode:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [db]);

  const theme = useMemo(() => getThemeColors(mode), [mode]);

  // Dynamically sync Android system window background and navigation bar icon contrast
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.background).catch(() => {});
    if (Platform.OS === 'android') {
      NavigationBar.setStyle(mode === 'light' ? 'light' : 'dark');
    }
  }, [mode, theme.background]);

  const setThemeMode = useCallback(
    (nextMode: ThemeMode) => {
      setMode(nextMode);
      saveThemeMode(db, nextMode).catch((err) => {
        console.error('Failed to persist theme mode:', err);
      });
    },
    [db]
  );

  const toggleTheme = useCallback(() => {
    setMode((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      saveThemeMode(db, next).catch((err) => {
        console.error('Failed to persist theme mode:', err);
      });
      return next;
    });
  }, [db]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      isDark: mode === 'dark',
      theme,
      setThemeMode,
      toggleTheme,
    }),
    [mode, setThemeMode, theme, toggleTheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useAppTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
