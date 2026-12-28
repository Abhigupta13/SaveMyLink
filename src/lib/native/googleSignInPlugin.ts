import { registerPlugin } from '@capacitor/core';

export interface GoogleSignInPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  signIn(options: { serverClientId: string }): Promise<{ idToken: string }>;
}

export const GoogleSignInNative = registerPlugin<GoogleSignInPlugin>('GoogleSignIn', {
  web: () => import('./googleSignInWeb').then(m => m.default),
});