import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { HeyJarvisMode, HeyJarvisUnavailableReason } from '@/lib/heyJarvis';

export type MicPermissionState = 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied';

export interface HeyJarvisWakeStatus {
  listening: boolean;
  mode: HeyJarvisMode;
  reason?: HeyJarvisUnavailableReason;
}

export interface HeyJarvisPlugin {
  checkPermissions(): Promise<{ microphone: MicPermissionState }>;
  requestPermissions(): Promise<{ microphone: MicPermissionState }>;
  requestMicAccess(): Promise<{ microphone: MicPermissionState }>;
  getListeningMode(): Promise<{ mode: HeyJarvisMode }>;
  getWakeStatus(): Promise<HeyJarvisWakeStatus>;
  downloadWakeModel(): Promise<void>;
  start(options: { mode: Exclude<HeyJarvisMode, 'off'> }): Promise<void>;
  stop(): Promise<void>;
  speak(options: { text: string; lang?: string }): Promise<void>;
  stopSpeak(): Promise<void>;
  addListener(
    eventName: 'wake' | 'stopped' | 'unavailable',
    listenerFunc: (ev?: { reason?: HeyJarvisUnavailableReason }) => void,
  ): Promise<PluginListenerHandle>;
}

export const HeyJarvisNative = registerPlugin<HeyJarvisPlugin>('HeyJarvis', {
  web: () => import('./heyJarvisWeb').then(m => m.default),
});