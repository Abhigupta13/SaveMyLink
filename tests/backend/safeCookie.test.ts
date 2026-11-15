import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const jar = vi.hoisted(() => ({
  value: undefined as string | undefined,
  options: undefined as Record<string, unknown> | undefined,
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name === 'safeAuth' && jar.value ? { name, value: jar.value } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => {
      if (name === 'safeAuth') {
        jar.value = value;
        jar.options = options;
      }
    },
    delete: (name: string) => {
      if (name === 'safeAuth') jar.value = undefined;
    },
  }),
}));

import { grantSafe, hasSafe, revokeSafe } from '@/lib/safeCookie';

const SECRET = 'suite-safe-cookie-secret';

function sign(payload: string, secret = SECRET) {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

describe('private safe cookie', () => {
  beforeEach(() => {
    jar.value = undefined;
    jar.options = undefined;
    process.env.NEXTAUTH_SECRET = SECRET;
  });

  test('a correct PIN grant opens the safe for that account only', async () => {
    await grantSafe('user-a');
    expect(await hasSafe('user-a')).toBe(true);
    expect(await hasSafe('user-b')).toBe(false);
    expect(jar.options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 12 * 3600,
    });
  });

  test('a changed signature, a different secret, or a lapsed expiry does not open it', async () => {
    await grantSafe('user-a');
    jar.value = `${jar.value}ff`;
    expect(await hasSafe('user-a')).toBe(false);

    const exp = Date.now() + 60_000;
    jar.value = `user-a.${exp}.${sign(`user-a.${exp}`, 'other-secret')}`;
    expect(await hasSafe('user-a')).toBe(false);

    const past = Date.now() - 1_000;
    jar.value = `user-a.${past}.${sign(`user-a.${past}`)}`;
    expect(await hasSafe('user-a')).toBe(false);
  });

  test('a missing or broken cookie is locked, and revoke destroys the grant', async () => {
    expect(await hasSafe('user-a')).toBe(false);
    jar.value = 'not-a-grant';
    expect(await hasSafe('user-a')).toBe(false);

    await grantSafe('user-a');
    await revokeSafe();
    expect(jar.value).toBeUndefined();
    expect(await hasSafe('user-a')).toBe(false);
  });
});
