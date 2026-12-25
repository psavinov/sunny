import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { showError } from '../ui/toasts';

/** Result of a database query that follows changes, also from other tabs. Undefined while loading. */
export function useLive<T>(query: () => Promise<T>): T | undefined {
  const [value, setValue] = useState<T>();
  const [run] = useState(() => query);
  useEffect(() => {
    const s = liveQuery(run).subscribe({ next: setValue, error: showError });
    return () => s.unsubscribe();
  }, [run]);
  return value;
}
