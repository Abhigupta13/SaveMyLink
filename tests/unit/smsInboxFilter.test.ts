import { describe, expect, test } from 'vitest';
import { filterVisibleSms, smsListEmptyCopy } from '@/lib/smsInboxFilter';
import type { SmsInboxRow } from '@/lib/native/smsInboxPlugin';

const rows: SmsInboxRow[] = [
  { id: '1', address: 'JD-HDFCBK', body: 'OTP 1234', date: 1, read: true },
  { id: '2', address: '+919999999999', body: 'Hello', date: 2, read: false },
];

describe('smsInboxFilter', () => {
  test('hideSaved filters saved ids', () => {
    const visible = filterVisibleSms(rows, {
      hideSaved: true,
      savedIds: new Set(['1']),
      query: '',
      labelFor: a => a,
    });
    expect(visible.map(r => r.id)).toEqual(['2']);
  });

  test('search matches body and address', () => {
    const visible = filterVisibleSms(rows, {
      hideSaved: false,
      savedIds: new Set(),
      query: 'otp',
      labelFor: () => '',
    });
    expect(visible).toHaveLength(1);
    expect(visible[0].id).toBe('1');
  });

  test('smsListEmptyCopy distinguishes error, empty, and filters', () => {
    expect(smsListEmptyCopy(0, 0, 'read failed')).toBe('read failed');
    expect(smsListEmptyCopy(0, 0, null)).toBe('No classic SMS in the inbox yet.');
    expect(smsListEmptyCopy(2, 0, null)).toBe('No messages match your filters.');
    expect(smsListEmptyCopy(2, 1, null)).toBe('');
  });
});