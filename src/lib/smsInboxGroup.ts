import type { SmsInboxRow } from '@/lib/native/smsInboxPlugin';

export type SmsDayGroup = { label: string; items: SmsInboxRow[] };

function dayLabel(d: Date, now: Date): string {
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const today = startOf(now).getTime();
  const that = startOf(d).getTime();
  const diffDays = Math.round((today - that) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
}

export function groupSmsByDay(rows: SmsInboxRow[], now = new Date()): SmsDayGroup[] {
  const sorted = [...rows].sort((a, b) => b.date - a.date);
  const map = new Map<string, SmsInboxRow[]>();
  for (const row of sorted) {
    const label = dayLabel(new Date(row.date), now);
    const bucket = map.get(label);
    if (bucket) bucket.push(row);
    else map.set(label, [row]);
  }
  return [...map.entries()].map(([label, items]) => ({ label, items }));
}