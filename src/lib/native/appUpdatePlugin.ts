import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type AppUpdateInstallResult = { status?: 'needPermission' };

export interface AppUpdatePlugin {
  install(options: { url: string }): Promise<AppUpdateInstallResult | void>;
  addListener(
    eventName: 'progress',
    listenerFunc: (event: { percent: number }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'error',
    listenerFunc: (event: { message: string }) => void,
  ): Promise<PluginListenerHandle>;
}

export const AppUpdateNative = registerPlugin<AppUpdatePlugin>('AppUpdate', {
  web: () => import('./appUpdateWeb').then(m => m.default),
});