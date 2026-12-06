import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState, type DependencyList } from 'react';

export interface FocusLoadState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Runs `loader` every time the screen gains focus and whenever `deps` change.
 * `reload` forces another run while the screen stays focused.
 */
export function useFocusLoad<T>(loader: () => Promise<T>, deps: DependencyList): FocusLoadState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      setLoading(true);
      loader().then(
        (result) => {
          if (cancelled) return;
          setData(result);
          setError(null);
          setLoading(false);
        },
        (e: unknown) => {
          if (cancelled) return;
          setError(e instanceof Error ? e.message : String(e));
          setLoading(false);
        },
      );
      return () => {
        cancelled = true;
      };
      // The caller owns the dependency list; `version` forces a reload.
      // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/use-memo
    }, [version, ...deps]),
  );

  return { data, loading, error, reload };
}
