import { describe, expect, test } from 'vitest';
import { normalizeSmsPerm } from '@/lib/native/smsInbox';

describe('normalizeSmsPerm', () => {
  test('maps Capacitor states', () => {
    expect(normalizeSmsPerm('granted')).toBe('granted');
    expect(normalizeSmsPerm('denied')).toBe('denied');
    expect(normalizeSmsPerm('prompt')).toBe('needs_access');
    expect(normalizeSmsPerm('prompt-with-rationale')).toBe('needs_access');
  });
});