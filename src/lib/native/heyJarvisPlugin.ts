import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { HeyJarvisMode } from '@/lib/heyJarvis';

export type MicPermissionState = 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied';

export interface HeyJarvisPlugin {
  checkPermissions(): Promise<{ microphone: MicPermissionState }>;
  requestPermissions(): Promise<{ microphone: MicPermissionState }>;
  requestMicAccess(): Promise<{ microphone: MicPermissionState }>;
  getListeningMode(): Promise<{ mode: HeyJarvisMode }>;
  start(options: { mode: Exclude<HeyJarvisMode, 'off'> }): Promise<void>;
  stop(): Promise<void>;
  speak(options: { text: string; lang?: string }): Promise<void>;
  stopSpeak(): Promise<void>;
  addListener(
    eventName: 'wake' | 'stopped',
    listenerFunc: () => void,
  ): Promise<PluginListenerHandle>;
}

export const HeyJarvisNative = registerPlugin<HeyJarvisPlugin>('HeyJarvis', {
  web: () => import('./heyJarvisWeb').then(m => m.default),
});