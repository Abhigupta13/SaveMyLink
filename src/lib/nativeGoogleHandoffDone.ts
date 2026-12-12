import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import connectToDatabase from '@/lib/mongodb';
import { NativeAuthCode } from '@/lib/models/NativeAuthCode';
import { hashSecret, nativeAuthDeepLink, newSecret, NATIVE_CODE_TTL_MS } from '@/lib/nativeAuth';
import { nativeReturnPage } from '@/lib/nativeReturn';

/** sha256 rendered base64url is 43 characters. Validated because it is echoed into OAuth state. */
export const NATIVE_HANDOFF_CHALLENGE = /^[A-Za-z0-9_-]{32,128}$/;

function failurePage(message: string) {
  return new NextResponse(
    `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Returning to the app…</title>
<style>
  :root { color-scheme: light dark; }
  body { margin:0; min-height:100dvh; display:flex; flex-direction:column; align-items:center;
         justify-content:center; gap:14px; padding:24px; text-align:center;
         font: 500 15px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
         background:#faf9f7; color:#3d3a36; }
  @media (prefers-color-scheme: dark) { body { background:#1c1b19; color:#e8e4de; } }
  a { color:#c96442; }
</style>
</head><body><p>${message}</p><p><a href="/auth/signin">Open sign-in</a></p></body></html>`,
  {
    status: 400,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  },
  );
}

/**
 * Google OAuth finished in a Custom Tab: mint the one-time code and show the return page that
 * deep-links back into the WebView. Shared by /auth/native/done; /api/auth/native/done redirects
 * here so in-flight tabs and NextAuth path collisions stay safe.
 */
export async function respondNativeGoogleHandoffDone(challenge: string): Promise<NextResponse> {
  if (!NATIVE_HANDOFF_CHALLENGE.test(challenge)) {
    return failurePage('This sign-in link is malformed. Start again from the app.');
  }

  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return failurePage('Sign-in did not complete. Close this tab and try again from the app.');
  }

  const code = newSecret();
  try {
    await connectToDatabase();
    await NativeAuthCode.create({
      codeHash: hashSecret(code),
      challenge,
      userId: session.user.id,
      expiresAt: new Date(Date.now() + NATIVE_CODE_TTL_MS),
    });
  } catch (err) {
    console.error('[native auth] could not store handoff code:', err);
    return failurePage('Could not finish signing in. Close this tab and try again.');
  }

  return nativeReturnPage(nativeAuthDeepLink(code), 'Signed in. Returning to the app…');
}