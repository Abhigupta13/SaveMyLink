'use client';

import { WifiOff } from 'lucide-react';
import { useNavigatorOnline } from '@/hooks/useNavigatorOnline';

/**
 * Full-screen gate was replaced with a banner so cached personal lists stay visible when data drops.
 * Writes are hidden on list screens while offline.
 */
export default function NetworkGate() {
  const offline = !useNavigatorOnline();

  if (!offline) return null;

  return (
    <div className="network-offline-banner" role="alert">
      <WifiOff size={18} aria-hidden />
      <span>No connection — open lists may show data saved on this phone. Reconnect to sync.</span>
      <button
        type="button"
        className="network-offline-banner-retry"
        onClick={() => window.location.reload()}
      >
        Retry
      </button>
    </div>
  );
}