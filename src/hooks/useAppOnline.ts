'use client';

import { useNavigatorOnline } from '@/hooks/useNavigatorOnline';

/** Mirrors NetworkGate — use to hide writes while offline. */
export function useAppOnline(): boolean {
  return useNavigatorOnline();
}