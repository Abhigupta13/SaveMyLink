'use client';

import { isNativeApp } from '@/lib/nativeBridge';
import { GoogleSignInNative } from './googleSignInPlugin';

export async function nativeGoogleSignInAvailable(): Promise<boolean> {
  if (!(await isNativeApp())) return false;
  try {
    const { available } = await GoogleSignInNative.isAvailable();
    return !!available;
  } catch {
    return false;
  }
}

export async function requestNativeGoogleIdToken(serverClientId: string): Promise<string> {
  if (!serverClientId.trim()) throw new Error('Google client id is not configured');
  const { idToken } = await GoogleSignInNative.signIn({ serverClientId: serverClientId.trim() });
  if (!idToken) throw new Error('Google did not return a sign-in token');
  return idToken;
}