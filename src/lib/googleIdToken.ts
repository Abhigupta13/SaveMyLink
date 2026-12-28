import type { GoogleProfile } from '@/lib/googleAccount';

type TokenInfo = {
  aud?: string;
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  picture?: string;
  error?: string;
  error_description?: string;
};

/**
 * Verify a Google ID token from the Android Credential Manager flow.
 * Audience must match our web OAuth client id (GOOGLE_CLIENT_ID).
 */
export async function verifyGoogleIdToken(idToken: string): Promise<GoogleProfile> {
  const expectedAud = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!expectedAud) throw new Error('Google sign-in is not configured on the server');

  const token = idToken.trim();
  if (!token) throw new Error('That sign-in did not include a token');

  const res = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`,
    { cache: 'no-store' },
  );
  const data = (await res.json()) as TokenInfo;
  if (!res.ok || data.error) {
    throw new Error(data.error_description || data.error || 'That Google sign-in could not be verified');
  }
  if (data.aud !== expectedAud) {
    throw new Error('That Google sign-in was for a different app');
  }
  const verified = data.email_verified === true || data.email_verified === 'true';
  if (!verified || !data.email) {
    throw new Error('Google did not verify that email address');
  }
  return { email: data.email, name: data.name ?? null, image: data.picture ?? null };
}