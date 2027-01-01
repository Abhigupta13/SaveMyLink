'use client';

import Link from 'next/link';
import { X, Copy, StickyNote, CheckSquare, Wallet, Trash2 } from 'lucide-react';
import { useFeedback } from '@/components/ui/Feedback';
import { useUser } from '@/components/UserContext';
import type { SavedSmsRow } from '@/actions/savedSms';
import { setSavedSmsPrivate, deleteSavedSms } from '@/actions/savedSms';
import type { SmsConvertedKind } from '@/lib/models/SavedSms';
import { formatDay } from '@/lib/time';
import { suggestAmountFromSms } from '@/lib/smsParse';
import { useMemo, useState } from 'react';
import { initialFor } from '@/lib/avatar';

export default function SavedSmsDetailSheet({
  row,
  onClose,
  onUpdated,
  onConvert,
  onDeleted,
}: {
  row: SavedSmsRow;
  onClose: () => void;
  onUpdated: () => void;
  onConvert: (kind: SmsConvertedKind) => void;
  onDeleted: () => void;
}) {
  const { toast, confirm } = useFeedback();
  const expensesOff = useUser().isFeatureOff('expenses');
  const [busy, setBusy] = useState(false);

  const when = useMemo(() => formatDay(row.receivedAt), [row.receivedAt]);
  const amountHint = useMemo(() => suggestAmountFromSms(row.body), [row.body]);
  const label = row.senderName || row.address || 'Unknown';

  const copyBody = async () => {
    try {
      await navigator.clipboard.writeText(row.body);
      toast('Copied', 'success');
    } catch {
      toast('Could not copy', 'error');
    }
  };

  const togglePrivate = async () => {
    setBusy(true);
    const res = await setSavedSmsPrivate(row._id, !row.isPrivate);
    setBusy(false);
    if (!res.success) return toast(res.error, 'error');
    onUpdated();
  };

  const remove = async () => {
    const ok = await confirm({
      title: 'Delete saved message?',
      message: 'This removes it from your account, not from your phone inbox.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    const res = await deleteSavedSms(row._id);
    setBusy(false);
    if (!res.success) return toast(res.error, 'error');
    toast('Deleted', 'success');
    onDeleted();
  };

  const convertedLabel = row.convertedTo
    ? row.convertedTo.kind === 'note'
      ? 'Note'
      : row.convertedTo.kind === 'task'
        ? 'Task'
        : row.convertedTo.kind === 'contact'
          ? 'Contact'
          : 'Expense'
    : null;

  const rid = row.convertedTo?.recordId;
  const convertedHref =
    row.convertedTo && rid
      ? row.convertedTo.kind === 'note'
        ? `/notes?id=${rid}`
        : row.convertedTo.kind === 'task'
          ? `/tasks?id=${rid}`
          : row.convertedTo.kind === 'contact'
            ? `/contacts?id=${rid}`
            : `/expenses?id=${rid}`
      : null;

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal sheet sms-detail-sheet" role="dialog" aria-labelledby="sms-detail-title" onClick={e => e.stopPropagation()}>
        <div className="sheet-head">
          <div className="sms-detail-head">
            <span className="sms-row-avatar" aria-hidden="true">{initialFor(label, row.address)}</span>
            <div>
              <h2 id="sms-detail-title" className="modal-title sms-detail-title">{label}</h2>
              <p className="sms-detail-meta">{when}{row.address ? ` · ${row.address}` : ''}</p>
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        {amountHint != null && (
          <p className="sms-amount-pill">₹{amountHint.toLocaleString('en-IN')}</p>
        )}

        {convertedLabel && convertedHref && (
          <p className="sms-converted-banner">
            Converted to {convertedLabel}. Open{' '}
            <Link href={convertedHref}>{convertedLabel}</Link> to edit.
          </p>
        )}

        <pre className="sms-detail-body">{row.body}</pre>

        <div className="sms-detail-actions">
          <button type="button" className="btn secondary" onClick={copyBody} disabled={busy}>
            <Copy size={16} /> Copy
          </button>
          <label className="set-row sms-private-row">
            <span className="set-row-text">
              <span className="set-row-title">Private Safe</span>
            </span>
            <span className="switch">
              <input type="checkbox" checked={row.isPrivate} onChange={togglePrivate} disabled={busy} />
              <span className="slider round" />
            </span>
          </label>
        </div>

        <p className="sms-convert-label">Convert to</p>
        <div className="sms-convert-grid">
          <button type="button" className="btn secondary" onClick={() => onConvert('note')} disabled={busy}>
            <StickyNote size={16} /> Note
          </button>
          <button type="button" className="btn secondary" onClick={() => onConvert('task')} disabled={busy}>
            <CheckSquare size={16} /> Task
          </button>
          {!expensesOff && (
            <button type="button" className="btn secondary" onClick={() => onConvert('expense')} disabled={busy}>
              <Wallet size={16} /> Expense
            </button>
          )}
        </div>

        <button type="button" className="btn ghost sms-delete-btn" onClick={remove} disabled={busy}>
          <Trash2 size={16} /> Delete from account
        </button>
      </div>
    </div>
  );
}