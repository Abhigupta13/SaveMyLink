import { describe, expect, test } from 'vitest';
import { filterVisibleSms, filterSavedSmsRows, smsListEmptyCopy } from '@/lib/smsInboxFilter';
import type { SmsInboxRow } from '@/lib/native/smsInboxPlugin';

const rows: SmsInboxRow[] = [
  { id: '1', address: 'JD-HDFCBK', body: 'OTP 1234', date: 1, read: true },
  { id: '2', address: '+919999999999', body: 'Hello', date: 2, read: false },
];

const baseOpts = {
  savedSourceKeys: new Set<string>(),
  dismissedDeviceIds: new Set<string>(),
  resolveSourceKey: () => null as string | null,
  query: '',
  labelFor: (a: string) => a,
};

describe('smsInboxFilter', () => {
  test('saved source keys hide messages', () => {
    const visible = filterVisibleSms(rows, {
      ...baseOpts,
      savedSourceKeys: new Set(['key1']),
      resolveSourceKey: m => (m.id === '1' ? 'key1' : null),
    });
    expect(visible.map(r => r.id)).toEqual(['2']);
  });

  test('legacy device ids hide messages', () => {
    const visible = filterVisibleSms(rows, {
      ...baseOpts,
      legacySavedDeviceIds: new Set(['2']),
    });
    expect(visible.map(r => r.id)).toEqual(['1']);
  });

  test('search matches body and address', () => {
    const visible = filterVisibleSms(rows, {
      ...baseOpts,
      query: 'otp',
      labelFor: () => '',
    });
    expect(visible).toHaveLength(1);
    expect(visible[0].id).toBe('1');
  });

  test('filterSavedSmsRows searches sender and body', () => {
    const saved = filterSavedSmsRows(
      [{ senderName: 'Bank', address: 'X', body: 'debited 100' }],
      'debited',
    );
    expect(saved).toHaveLength(1);
  });

  test('smsListEmptyCopy distinguishes error, empty, and filters', () => {
    expect(smsListEmptyCopy(0, 0, 'read failed')).toBe('read failed');
    expect(smsListEmptyCopy(0, 0, null)).toBe('No classic SMS in the inbox yet.');
    expect(smsListEmptyCopy(2, 0, null)).toBe('No messages match your filters.');
    expect(smsListEmptyCopy(2, 1, null)).toBe('');
  });
});