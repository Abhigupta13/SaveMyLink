import { cacheGet, cacheIsFresh, cacheSet } from '@/lib/clientQueryCache';

export type StaleQueryUi = {
  setLoading: (v: boolean) => void;
  setRefreshing: (v: boolean) => void;
  setFailed: (v: boolean) => void;
};

/** Apply cached data immediately; refresh in the background when stale. */
export async function runStaleQuery<T>(opts: {
  namespace: string;
  cacheKey: string;
  force?: boolean;
  ui: StaleQueryUi;
  fetch: () => Promise<T>;
  apply: (data: T) => void;
  /** Write last-good payload to device storage (offline cold start). */
  persist?: (data: T) => void | Promise<void>;
  /** Read device storage when memory cache is empty (e.g. after reload offline). */
  durableRead?: () => Promise<T | null>;
}): Promise<void> {
  const cached = !opts.force ? cacheGet<T>(opts.namespace, opts.cacheKey) : null;
  let durable: T | null = null;

  if (!cached && !opts.force && opts.durableRead) {
    try {
      durable = await opts.durableRead();
    } catch {
      durable = null;
    }
  }

  if (cached) {
    opts.apply(cached.data);
    opts.ui.setFailed(false);
    opts.ui.setLoading(false);
    if (cacheIsFresh(cached.fetchedAt)) return;
    opts.ui.setRefreshing(true);
  } else if (durable) {
    opts.apply(durable);
    opts.ui.setFailed(false);
    opts.ui.setLoading(false);
    opts.ui.setRefreshing(true);
  } else {
    opts.ui.setFailed(false);
    opts.ui.setLoading(true);
  }

  try {
    const data = await opts.fetch();
    opts.apply(data);
    cacheSet(opts.namespace, opts.cacheKey, data);
    opts.ui.setFailed(false);
    if (opts.persist) await opts.persist(data);
  } catch (err) {
    console.error('runStaleQuery failed:', err);
    if (!cached && !durable) opts.ui.setFailed(true);
  } finally {
    opts.ui.setLoading(false);
    opts.ui.setRefreshing(false);
  }
}
