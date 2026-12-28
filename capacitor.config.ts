import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Production APKs load the hosted site directly (`server.url`) so Capacitor native plugins
 * (Browser, SmsInbox, GoogleSignIn, …) inject on the real origin. A local `capacitor-web/` hop
 * left plugins as web stubs after `window.location` to Vercel.
 *
 * With no network, MainActivity loads `capacitor-web/index.html?offline=1` (see MainActivity.java).
 * Tunnel dev uses `CAP_SERVER_URL` to point the WebView at a temporary host.
 *
 * Mirrors CANONICAL_APP_URL in src/lib/url.ts. Deliberately not imported from there: the Capacitor
 * CLI loads this file outside the Next build, where the `@/` path alias does not resolve.
 */
const PRODUCTION_URL = 'https://allyouneedvault.vercel.app';

/**
 * Point at a tunnel for a device test with `CAP_SERVER_URL=https://… npx cap sync android`, so the
 * throwaway address lives in a shell for ten minutes instead of in git forever.
 */
const TUNNEL_URL = process.env.CAP_SERVER_URL?.trim() || '';

/** The hosts that expire while you are still looking at them. */
const EPHEMERAL = /\b(pinggy|ngrok|trycloudflare|loca\.lt|localtunnel|serveo)\b/i;

// A guard rather than a comment, because the comment was already there and did not stop it. This
// fires at `cap sync`, when the mistake is one edit away — not at install time on someone's phone.
if (EPHEMERAL.test(PRODUCTION_URL)) {
  throw new Error(
    'capacitor.config.ts: PRODUCTION_URL is a temporary tunnel. It gets baked into the APK and ' +
    'dies within the hour. Restore the real domain and use CAP_SERVER_URL for tunnel testing.',
  );
}

// The one http address allowed: the phone's own localhost, forwarded to this PC by `adb reverse`.
// Browsers treat localhost as a secure context, so the mic still works. See the run-android-usb skill.
const USB_DEV = /^http:\/\/localhost(:\d+)?\/?$/.test(TUNNEL_URL);

if (TUNNEL_URL && !USB_DEV && !TUNNEL_URL.startsWith('https://')) {
  throw new Error(`capacitor.config.ts: CAP_SERVER_URL must be https (or http://localhost over USB), got "${TUNNEL_URL}" — the mic dies without a secure context.`);
}

const config: CapacitorConfig = {
  // appId is the package identity Android installs under, and it is NOT the display name. Changing
  // it would make this a different app: every existing install would be orphaned rather than
  // updated, and the com.allyouneed.app:// deep link that carries a finished Google sign-in
  // back into the WebView would stop resolving. It stays as it is; only the label changes.
  appId: 'com.allyouneed.app',
  appName: 'ALL you need',
  // Unused in remote mode, but `cap sync` copies this directory into the APK, so it must not be
  // `public`. It was, and the shipped APK carried real user MOM recordings out of public/uploads
  // plus a 4.8 MB copy of the previous APK — half the download, and a privacy leak in a file
  // anyone could unzip. An empty directory is the whole fix.
  webDir: 'capacitor-web',
  server: {
    url: TUNNEL_URL || PRODUCTION_URL,
    allowNavigation: ['allyouneedvault.vercel.app'],
    // Android blocks plain http by default. Only the USB dev build may use it.
    ...(USB_DEV ? { cleartext: true } : {}),
  },
};

export default config;
