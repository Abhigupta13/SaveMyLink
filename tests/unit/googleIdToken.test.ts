import { afterEach, describe, expect, test, vi } from 'vitest';
import { verifyGoogleIdToken } from '@/lib/googleIdToken';

describe('verifyGoogleIdToken', () => {
  const original = process.env.GOOGLE_CLIENT_ID;

  afterEach(() => {
    process.env.GOOGLE_CLIENT_ID = original;
    vi.restoreAllMocks();
  });

  test('rejects when server client id is unset', async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    await expect(verifyGoogleIdToken('tok')).rejects.toThrow(/not configured/i);
  });

  test('rejects wrong audience', async () => {
    process.env.GOOGLE_CLIENT_ID = 'web-client';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ aud: 'other', email: 'a@b.com', email_verified: 'true' }),
      })) as unknown as typeof fetch,
    );
    await expect(verifyGoogleIdToken('tok')).rejects.toThrow(/different app/i);
  });

  test('accepts verified email for matching audience', async () => {
    process.env.GOOGLE_CLIENT_ID = 'web-client';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          aud: 'web-client',
          email: 'User@Example.com',
          email_verified: 'true',
          name: 'User',
        }),
      })) as unknown as typeof fetch,
    );
    const profile = await verifyGoogleIdToken('tok');
    expect(profile.email).toBe('User@Example.com');
    expect(profile.name).toBe('User');
  });
});