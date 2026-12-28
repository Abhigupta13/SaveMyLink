import connectToDatabase from '@/lib/mongodb';
import { User } from '@/lib/models/User';
import { SUSPENDED_ERROR } from '@/lib/suspension';

export type GoogleProfile = { email: string; name?: string | null; image?: string | null };

/**
 * Shared by web Google OAuth (signIn callback) and Android ID-token sign-in.
 * Throws on deleted/suspended; returns the Mongo user row id for session minting.
 */
export async function upsertGoogleAccount(profile: GoogleProfile): Promise<{ id: string; email: string; name?: string }> {
  const email = profile.email?.toLowerCase();
  if (!email) throw new Error('Google account has no email');

  await connectToDatabase();
  const existing = await User.findOne({ email });

  if (existing?.deletedAt) throw new Error('This account has been deleted');
  if (existing?.suspendedAt) throw new Error(SUSPENDED_ERROR);

  if (!existing) {
    const created = await User.create({
      email,
      name: profile.name ?? undefined,
      image: profile.image ?? undefined,
      emailVerified: new Date(),
    });
    return { id: String(created._id), email, name: created.name ?? undefined };
  }

  if (!existing.emailVerified) {
    existing.emailVerified = new Date();
    await existing.save();
  }

  return { id: String(existing._id), email, name: existing.name ?? undefined };
}

/**
 * Web OAuth signIn callback: redirect URL for suspension instead of throwing.
 */
export async function upsertGoogleAccountForOAuth(profile: GoogleProfile): Promise<true | '/suspended' | false> {
  const email = profile.email?.toLowerCase();
  if (!email) return false;
  try {
    await connectToDatabase();
    const existing = await User.findOne({ email });
    if (existing?.deletedAt) return false;
    if (existing?.suspendedAt) return '/suspended';
    if (!existing) {
      await User.create({
        email,
        name: profile.name ?? undefined,
        image: profile.image ?? undefined,
        emailVerified: new Date(),
      });
    } else if (!existing.emailVerified) {
      existing.emailVerified = new Date();
      await existing.save();
    }
    return true;
  } catch (err) {
    console.error('[google signIn] could not upsert user:', err);
    return false;
  }
}