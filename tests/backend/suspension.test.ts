import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { SUSPENDED_ERROR } from '@/lib/suspension';

describe('suspended sign-in', () => {
  test('the token the sign-in page matches is exact', () => {
    expect(SUSPENDED_ERROR).toBe('ACCOUNT_SUSPENDED');
  });

  test('authorize throws it and the sign-in page compares it', () => {
    const auth = readFileSync('src/lib/auth.ts', 'utf8');
    const signin = readFileSync('src/app/auth/signin/page.tsx', 'utf8');
    expect(auth).toContain('SUSPENDED_ERROR');
    expect(signin).toContain('SUSPENDED_ERROR');
  });
});
