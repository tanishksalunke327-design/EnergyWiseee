import { useEffect, useState } from 'react';

/**
 * Debounces a rapidly changing value (e.g., table search input) to prevent
 * unnecessary filtering and DOM re-renders on every keystroke.
 */
export function useDebounce<T>(value: T, delayMs = 200): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const handle = setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => clearTimeout(handle);
  }, [value, delayMs]);

  return debounced;
}
