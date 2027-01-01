import { Capacitor } from '@capacitor/core';
import type { HeyJarvisMode } from '@/lib/heyJarvis';
import { HeyJarvisNative } from '@/lib/native/heyJarvisPlugin';

function nativeFail(e: unknown): Error {
  const msg = e instanceof Error ? e.message : String(e);
  if (/not implemented|unimplemented/i.test(msg)) return new Error('update');
  if (msg === 'mic' || /permission/i.test(msg)) return new Error('mic');
  return new Error('native');
}

/** Serialize native start/stop so panel close cannot overlap with resumeWake. */
let nativeWakeChain: Promise<void> = Promise.resolve();

function enqueueNative<T>(fn: () => Promise<T>): Promise<T> {
  const run = nativeWakeChain.then(fn, fn);
  nativeWakeChain = run.then(() => {}, () => {});
  return run;
}

/** Android wake engine. Web "This app" uses Web Speech in the widget instead. */
export async function syncHeyJarvisNative(mode: HeyJarvisMode) {
  if (!Capacitor.isNativePlatform()) return;
  return enqueueNative(async () => {
    try {
      if (mode === 'off') {
        await HeyJarvisNative.stop();
        return;
      }
      const cur = await HeyJarvisNative.getListeningMode();
      if (cur.mode === mode) return;
      await HeyJarvisNative.stop();
      const perm = await HeyJarvisNative.requestMicAccess();
      if (perm.microphone !== 'granted') throw new Error('mic');
      await HeyJarvisNative.start({ mode });
    } catch (e) {
      throw nativeFail(e);
    }
  });
}

export async function ensureMicForHeyJarvis(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const perm = await HeyJarvisNative.requestMicAccess();
    return perm.microphone === 'granted';
  } catch (e) {
    throw nativeFail(e);
  }
}

export async function stopHeyJarvisNative() {
  if (!Capacitor.isNativePlatform()) return;
  return enqueueNative(async () => {
    try {
      await HeyJarvisNative.stop();
    } catch {
      /* already off */
    }
  });
}