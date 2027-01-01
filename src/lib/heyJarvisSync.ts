import { Capacitor } from '@capacitor/core';
import type { HeyJarvisMode } from '@/lib/heyJarvis';
import { HeyJarvisNative } from '@/lib/native/heyJarvisPlugin';

/** Android wake engine. Web "This app" uses Web Speech in the widget instead. */
export async function syncHeyJarvisNative(mode: HeyJarvisMode) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await HeyJarvisNative.stop();
    if (mode === 'open' || mode === 'running') {
      const perm = await HeyJarvisNative.requestMicAccess();
      if (perm.microphone !== 'granted') throw new Error('mic');
      await HeyJarvisNative.start({ mode });
    }
  } catch {
    throw new Error('native');
  }
}

export async function ensureMicForHeyJarvis(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  const perm = await HeyJarvisNative.requestMicAccess();
  return perm.microphone === 'granted';
}

export async function stopHeyJarvisNative() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await HeyJarvisNative.stop();
  } catch {
    /* already off */
  }
}