import { NextRequest } from 'next/server';
import { respondNativeGoogleHandoffDone } from '@/lib/nativeGoogleHandoffDone';

/**
 * Step two: Google has signed the person in inside the Custom Tab. Mint a one-time code and bounce
 * back into the app through the deep link. Lives under /auth (not /api/auth) so it cannot collide
 * with NextAuth's catch-all route.
 */
export async function GET(req: NextRequest) {
  const challenge = req.nextUrl.searchParams.get('challenge') ?? '';
  return respondNativeGoogleHandoffDone(challenge);
}