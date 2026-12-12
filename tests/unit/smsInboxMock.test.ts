import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  smsMockEnabled,
  smsMockGetPermission,
  smsMockListInbox,
  smsMockRequestPermission,
  smsMockResetPermission,
} from '@/lib/smsInboxMock';

describe('smsInboxMock', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    smsMockResetPermission();
  });

  test('enabled only on localhost with query flag', () => {
    vi.stubGlobal('window', {
      location: { hostname: 'localhost', search: '?smsMock=1' },
    });
    expect(smsMockEnabled()).toBe(true);

    vi.stubGlobal('window', {
      location: { hostname: 'allyouneedvault.vercel.app', search: '?smsMock=1' },
    });
    expect(smsMockEnabled()).toBe(false);
  });

  test('grant then lists sample messages', async () => {
    smsMockResetPermission();
    expect(smsMockGetPermission()).toBe('prompt');
    await expect(smsMockListInbox()).rejects.toThrow();
    smsMockRequestPermission();
    const rows = await smsMockListInbox();
    expect(rows.length).toBeGreaterThanOrEqual(2);
  });
});