import type { SmsInboxRow } from '@/lib/native/smsInboxPlugin';

export function filterVisibleSms(
  messages: SmsInboxRow[],
  opts: {
    hideSaved: boolean;
    savedIds: Set<string>;
    query: string;
    labelFor: (address: string) => string;
  },
): SmsInboxRow[] {
  const needle = opts.query.trim().toLowerCase();
  return messages.filter(m => {
    if (opts.hideSaved && opts.savedIds.has(m.id)) return false;
    if (!needle) return true;
    const label = opts.labelFor(m.address || '').toLowerCase();
    return (
      label.includes(needle)
      || (m.address || '').toLowerCase().includes(needle)
      || (m.body || '').toLowerCase().includes(needle)
    );
  });
}

export function smsListEmptyCopy(messagesLength: number, visibleLength: number, loadError: string | null): string {
  if (loadError) return loadError;
  if (messagesLength === 0) return 'No classic SMS in the inbox yet.';
  if (visibleLength === 0) return 'No messages match your filters.';
  return '';
}