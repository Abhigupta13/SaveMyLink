'use client';

import { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';

/** When `?id=` is present, run once after data is ready; optional cleanup clears the param. */
export function useOpenById(
  ready: boolean,
  onOpen: (id: string) => void,
  options?: { clearAfter?: boolean },
) {
  const searchParams = useSearchParams();
  const id = searchParams.get('id');

  useEffect(() => {
    if (!ready || !id) return;
    onOpen(id);
    if (options?.clearAfter && typeof window !== 'undefined') {
      const u = new URL(window.location.href);
      u.searchParams.delete('id');
      window.history.replaceState(null, '', u.pathname + u.search);
    }
  }, [ready, id, onOpen, options?.clearAfter]);
}