import { describe, expect, test } from 'vitest';
import { groupSmsByDay } from '@/lib/smsInboxGroup';
import type { SmsInboxRow } from '@/lib/native/smsInboxPlugin';

describe('groupSmsByDay', () => {
  test('groups by day labels', () => {
    const now = new Date('2026-12-28T12:00:00');
    const rows: SmsInboxRow[] = [
      { id: '1', address: 'A', body: 'today', date: now.getTime(), read: true },
      { id: '2', address: 'B', body: 'yesterday', date: now.getTime() - 86_400_000, read: true },
    ];
    const groups = groupSmsByDay(rows, now);
    expect(groups[0].label).toBe('Today');
    expect(groups[0].items[0].id).toBe('1');
    expect(groups.some(g => g.label === 'Yesterday')).toBe(true);
  });
});