import { useCallback, useEffect, useRef, useState } from 'react';

/** Loads something, and again every `every` milliseconds and on `reload`. */
export function usePolled<T>(load: () => Promise<T>, key: string, every: number) {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({
    key,
    data: null,
    error: null,
  });
  const loader = useRef(load);
  loader.current = load;
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const data = await loader.current();
      if (mine === turn.current) setState({ key, data, error: null });
    } catch (error) {
      if (mine === turn.current) {
        setState((old) => ({
          key,
          data: old.key === key ? old.data : null,
          error: message(error),
        }));
      }
    }
  }, [key]);

  useEffect(() => {
    void reload();
    const timer = setInterval(() => void reload(), every);
    return () => {
      clearInterval(timer);
      turn.current++;
    };
  }, [reload, every]);

  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : null, reload };
}

/** This computer's clock in seconds, once a second, for countdowns. */
export function useClock(): number {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Runs one thing at a time and keeps what went wrong, or the transaction that went right. */
export function useTask() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ label: string; hash: string | null } | null>(null);
  const running = useRef(false);

  const run = useCallback(async (label: string, task: () => Promise<{ hash?: string } | void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(label);
    setError(null);
    setDone(null);
    try {
      const result = await task();
      setDone({ label, hash: result?.hash ?? null });
    } catch (caught) {
      setError(message(caught));
    } finally {
      running.current = false;
      setBusy(null);
    }
  }, []);

  return { busy, setBusy, error, done, run };
}

export function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const changed = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  return route;
}

export function offerPath(contract: string, id: number): string {
  return `#/offer/${contract}/${id}`;
}
