import { useEffect, useState } from 'react';

/**
 * Debounces rapid text changes (e.g. search inputs) so TextInput responds in <16ms
 * while SQLite queries fire cleanly after typing pauses.
 */
export function useDebouncedValue<T>(value: T, delayMs = 135): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => {
      clearTimeout(timer);
    };
  }, [delayMs, value]);

  return debounced;
}
