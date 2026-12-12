'use client';

import { useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useUser } from '@/components/UserContext';
import type { SnapshotKind } from '@/lib/offlineSnapshotBudget';
import { persistListSnapshot, readListSnapshot } from '@/lib/offlineSnapshot';

export function useOfflineListContext() {
  const { data: session, status } = useSession();
  const { privateSafe } = useUser();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  const vault = (privateSafe ? '1' : '0') as '0' | '1';
  const ready = status === 'authenticated' && !!userId;
  return { userId: userId || '', vault, ready };
}

export function useOfflineListPersist(kind: SnapshotKind) {
  const { userId, vault, ready } = useOfflineListContext();

  const persist = useCallback(
    async (data: unknown) => {
      if (!ready) return;
      await persistListSnapshot(userId, vault, kind, data);
    },
    [ready, userId, vault, kind],
  );

  const durableRead = useCallback(async () => {
    if (!ready) return null;
    const hit = await readListSnapshot<unknown>(userId, vault, kind);
    return hit?.data ?? null;
  }, [ready, userId, vault, kind]);

  return { persist, durableRead, ready };
}