'use client';

import { useAppOnline } from '@/hooks/useAppOnline';

export default function OfflineSavedBanner() {
  const online = useAppOnline();
  if (online) return null;

  return (
    <div className="offline-saved-banner" role="status">
      You&apos;re offline — showing data saved on this device. Reconnect to add or change anything.
    </div>
  );
}