import { describe, expect, test } from 'vitest';
import { digestSha256Hex, smsSourceKey, smsSourceRaw, trimSmsBody } from '@/lib/smsSourceKey';

describe('smsSourceKey', () => {
  test('same content yields same key', async () => {
    const input = { address: 'JD-HDFC', body: 'Hello', date: 1_700_000_000_000 };
    const a = await smsSourceKey(input);
    const b = await smsSourceKey(input);
    expect(a).toBe(b);
    expect(a).toHaveLength(40);
  });

  test('raw normalizes address case', () => {
    expect(smsSourceRaw({ address: 'AB', body: 'x', date: 1 }))
      .toBe(smsSourceRaw({ address: 'ab', body: 'x', date: 1 }));
  });

  test('trimSmsBody caps length', () => {
    expect(trimSmsBody('a'.repeat(9000)).endsWith('…')).toBe(true);
  });

  test('digestSha256Hex is stable hex', async () => {
    const hex = await digestSha256Hex('test');
    expect(hex).toMatch(/^[a-f0-9]{64}$/);
  });
});