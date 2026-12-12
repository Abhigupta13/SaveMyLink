import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { isPublicPath } from '@/lib/sessionGate';

describe('session gate', () => {
  test('a stranger can open the landing page, auth, download, terms, and the suspended screen', () => {
    for (const path of ['/', '/auth', '/auth/signin', '/auth/signup', '/auth/native/done', '/terms', '/download', '/suspended']) {
      expect(isPublicPath(path), path).toBe(true);
    }
  });

  test('auth and Drive callbacks stay reachable without a session cookie', () => {
    for (const path of ['/api/auth', '/api/auth/native/handoff', '/api/drive', '/api/drive/callback', '/api/drive/connect']) {
      expect(isPublicPath(path), path).toBe(true);
    }
  });

  test('a lookalike prefix is still behind the gate', () => {
    for (const path of [
      '/downloads',
      '/authors',
      '/terms-of-service',
      '/api/drives',
      '/api/authenticate',
      '/api/files',
      '/api/files/abc',
      '/suspended-accounts',
      '/links',
      '/notes',
      '/cards',
      '/admin',
      '/profile',
    ]) {
      expect(isPublicPath(path), path).toBe(false);
    }
  });

  test('the proxy calls this function and does not keep a second copy of the rule', () => {
    const src = readFileSync('src/proxy.ts', 'utf8');
    expect(src).toContain('isPublicPath(');
    expect(src).not.toMatch(/function isPublic\b/);
  });
});
