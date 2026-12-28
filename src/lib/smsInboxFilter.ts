import type { SmsInboxRow } from '@/lib/native/smsInboxPlugin';

export function filterVisibleSms(
  messages: SmsInboxRow[],
  opts: {
    savedSourceKeys: Set<string>;
    legacySavedDeviceIds?: Set<string>;
    dismissedDeviceIds: Set<string>;
    resolveSourceKey: (m: SmsInboxRow) => string | null;
    query: string;
    labelFor: (address: string) => string;
  },
): SmsInboxRow[] {
  const needle = opts.query.trim().toLowerCase();
  return messages.filter(m => {
    if (opts.dismissedDeviceIds.has(m.id)) return false;
    if (opts.legacySavedDeviceIds?.has(m.id)) return false;
    const sk = opts.resolveSourceKey(m);
    if (sk && opts.savedSourceKeys.has(sk)) return false;
    if (!needle) return true;
    const label = opts.labelFor(m.address || '').toLowerCase();
    return (
      label.includes(needle)
      || (m.address || '').toLowerCase().includes(needle)
      || (m.body || '').toLowerCase().includes(needle)
    );
  });
}

export function filterSavedSmsRows<T extends { senderName: string; address: string; body: string }>(
  rows: T[],
  query: string,
): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return rows;
  return rows.filter(r =>
    r.senderName.toLowerCase().includes(needle)
    || r.address.toLowerCase().includes(needle)
    || r.body.toLowerCase().includes(needle),
  );
}

export function smsListEmptyCopy(messagesLength: number, visibleLength: number, loadError: string | null): string {
  if (loadError) return loadError;
  if (messagesLength === 0) return 'No classic SMS in the inbox yet.';
  if (visibleLength === 0) return 'No messages match your filters.';
  return '';
}