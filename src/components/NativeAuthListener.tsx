'use client';

import { useEffect } from 'react';
import { signIn } from 'next-auth/react';
import { closeNativeTab, takeVerifier } from '@/lib/nativeBridge';

/**
 * Catches the deep link that ends a Custom Tab flow and brings the result back into the WebView.
 *
 * Two links land here, both declared by the intent filter in AndroidManifest.xml:
 *
 *   com.allyouneed.app://auth?code=…   Google sign-in finished in Chrome. Spend the code for a
 *                                         session cookie in this WebView.
 *   com.allyouneed.app://drive?to=…    Drive consent finished. Nothing to spend — the refresh
 *                                         token was already stored server-side — so just reload the
 *                                         page that asked, which then shows the connected state.
 *
 * Separate from BackButtonListener deliberately, even though both listen on @capacitor/app: that
 * one is owned elsewhere, and two unrelated concerns sharing a component is how a change to one
 * quietly breaks the other.
 */
export default function NativeAuthListener() {
  useEffect(() => {
    let disposed = false;
    let remove: (() => void) | undefined;

    const handleDeepLink = (raw: string) => {
      if (!raw || disposed) return;

      let parsed: URL;
      try {
        parsed = new URL(raw);
      } catch {
        return;
      }
      if (parsed.protocol !== 'com.allyouneed.app:') return;

      void closeNativeTab();

      const action = parsed.host || parsed.pathname.replace(/^\/+/, '');

      if (action === 'auth') {
        const code = parsed.searchParams.get('code');
        if (!code) {
          window.location.assign('/auth/signin?error=' + encodeURIComponent('That sign-in could not be completed. Please try again.'));
          return;
        }
        const verifier = takeVerifier();
        if (!verifier) {
          window.location.assign('/auth/signin?error=' + encodeURIComponent('That sign-in could not be completed. Please try again.'));
          return;
        }
        void signIn('native-handoff', { code, verifier, callbackUrl: '/' });
        return;
      }

      if (action === 'drive') {
        const to = parsed.searchParams.get('to') || '/profile';
        window.location.assign(to.startsWith('/') && !to.startsWith('//') ? to : '/profile');
      }
    };

    const attach = async () => {
      const { Capacitor } = await import('@capacitor/core');
      if (!Capacitor.isNativePlatform()) return;
      const { App } = await import('@capacitor/app');

      const launch = await App.getLaunchUrl();
      if (launch?.url) handleDeepLink(launch.url);

      const handle = await App.addListener('appUrlOpen', ({ url }) => handleDeepLink(url));

      remove = () => { void handle.remove(); };
    };

    attach().catch((err) => console.error('[native auth] could not attach the deep-link listener:', err));

    return () => { disposed = true; remove?.(); };
  }, []);

  return null;
}