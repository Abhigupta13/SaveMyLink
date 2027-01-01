'use client';

import { useMemo, useState } from 'react';
import { createNote } from '@/actions/note';
import { createTask } from '@/actions/task';
import { createExpense } from '@/actions/expense';
import { createContact } from '@/actions/contact';
import { useFeedback } from '@/components/ui/Feedback';
import { useUser } from '@/components/UserContext';
import { firstLine, phonesMatch, suggestAmountFromSms } from '@/lib/smsParse';
import { markSavedSmsConverted } from '@/actions/savedSms';
import type { SmsConvertedKind } from '@/lib/models/SavedSms';
import { formatDay } from '@/lib/time';
import { X } from 'lucide-react';

type ContactHint = { _id?: string; name: string; phone?: string; email?: string };

export type SmsConvertSource = {
  body: string;
  address?: string;
  receivedAt: string;
};

export default function SmsSaveReviewSheet({
  savedSmsId,
  message,
  saveAs,
  senderLabel,
  contact,
  onDone,
  onCancel,
}: {
  savedSmsId: string;
  message: SmsConvertSource;
  saveAs: SmsConvertedKind;
  senderLabel: string;
  contact?: ContactHint | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { toast } = useFeedback();
  const expensesOff = useUser().isFeatureOff('expenses');
  const [saving, setSaving] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const [addContact, setAddContact] = useState(!contact);

  const when = useMemo(() => formatDay(message.receivedAt), [message.receivedAt]);

  const [noteTitle, setNoteTitle] = useState(senderLabel);
  const [noteBody, setNoteBody] = useState(
    `${message.body.trim()}\n\n— From SMS · ${senderLabel} · ${when}`,
  );

  const [taskTitle, setTaskTitle] = useState(firstLine(message.body) || senderLabel);
  const [taskDesc, setTaskDesc] = useState(message.body.trim());

  const suggestedAmount = useMemo(() => suggestAmountFromSms(message.body), [message.body]);
  const [expTitle, setExpTitle] = useState(senderLabel);
  const [expAmount, setExpAmount] = useState(suggestedAmount != null ? String(suggestedAmount) : '');
  const [expNotes, setExpNotes] = useState(message.body.trim());
  const [expMerchant, setExpMerchant] = useState(senderLabel);

  const [newContactName, setNewContactName] = useState(senderLabel);

  const save = async () => {
    setSaving(true);
    try {
      let contactRecordId: string | undefined;
      if (addContact && !contact && message.address) {
        const name = newContactName.trim() || senderLabel;
        const cr = await createContact({ name, phone: message.address, isPrivate });
        if (!cr.success) {
          toast(cr.error || 'Could not add contact', 'error');
          setSaving(false);
          return;
        }
        contactRecordId = cr.contact?._id ? String(cr.contact._id) : undefined;
      }

      let recordId: string | undefined;
      if (saveAs === 'note') {
        const res = await createNote({
          title: noteTitle.trim() || senderLabel,
          body: noteBody.trim(),
          isPrivate,
        });
        if (!res.success) {
          toast(res.error || 'Could not save note', 'error');
          setSaving(false);
          return;
        }
        recordId = res.note?._id ? String(res.note._id) : undefined;
      } else if (saveAs === 'task') {
        if (!taskTitle.trim()) {
          toast('Task title is required', 'error');
          setSaving(false);
          return;
        }
        const res = await createTask(taskTitle.trim(), {
          description: taskDesc.trim() || undefined,
          isPrivate,
        });
        if (!res.success) {
          toast(res.error || 'Could not save task', 'error');
          setSaving(false);
          return;
        }
        recordId = res.task?._id ? String(res.task._id) : undefined;
      } else {
        if (expensesOff) {
          toast('Expenses is turned off. Turn it on in Profile.', 'error');
          setSaving(false);
          return;
        }
        const amount = Number(expAmount.replace(/,/g, ''));
        if (!Number.isFinite(amount) || amount <= 0) {
          toast('Enter a valid amount', 'error');
          setSaving(false);
          return;
        }
        const res = await createExpense({
          title: expTitle.trim() || senderLabel,
          amount,
          merchant: expMerchant.trim() || undefined,
          notes: expNotes.trim() || undefined,
          isPrivate,
        });
        if (!res.success) {
          toast(res.error || 'Could not save expense', 'error');
          setSaving(false);
          return;
        }
        recordId = res.expense?._id ? String(res.expense._id) : undefined;
      }

      const markId = recordId || contactRecordId;
      const markKind = recordId ? saveAs : contactRecordId ? ('contact' as const) : null;
      if (markId && markKind) {
        const mark = await markSavedSmsConverted(savedSmsId, markKind, markId);
        if (!mark.success) toast(mark.error, 'error');
      }
      toast(`Saved as ${kindLabel}`, 'success');
      onDone();
    } finally {
      setSaving(false);
    }
  };

  const kindLabel = saveAs === 'note' ? 'Note' : saveAs === 'task' ? 'Task' : 'Expense';

  return (
    <div className="modal-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="modal sheet"
        role="dialog"
        aria-labelledby="sms-review-title"
        onClick={e => e.stopPropagation()}
      >
        <div className="sheet-head">
          <div>
            <h2 id="sms-review-title" className="modal-title" style={{ margin: 0 }}>
              Convert to {kindLabel}
            </h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onCancel}>
            <X size={20} />
          </button>
        </div>

        {contact ? (
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 12 }}>
            Matched contact: <strong style={{ color: 'var(--text-primary)' }}>{contact.name}</strong>
          </p>
        ) : message.address && (
          <label className="set-row" style={{ marginBottom: 12, padding: '10px 0', borderBottom: '1px solid var(--border-color)' }}>
            <span className="set-row-text">
              <span className="set-row-title">Add {senderLabel} to contacts</span>
              <span className="set-row-sub">{message.address}</span>
            </span>
            <span className="switch">
              <input type="checkbox" checked={addContact} onChange={e => setAddContact(e.target.checked)} />
              <span className="slider round" />
            </span>
          </label>
        )}

        {addContact && !contact && message.address && (
          <input
            className="input"
            value={newContactName}
            onChange={e => setNewContactName(e.target.value)}
            placeholder="Contact name"
            style={{ marginBottom: 12, width: '100%' }}
          />
        )}

        <label className="set-row" style={{ marginBottom: 16 }}>
          <span className="set-row-text">
            <span className="set-row-title">Private Safe</span>
            <span className="set-row-sub">Keep this record behind your PIN</span>
          </span>
          <span className="switch">
            <input type="checkbox" checked={isPrivate} onChange={e => setIsPrivate(e.target.checked)} />
            <span className="slider round" />
          </span>
        </label>

        {saveAs === 'note' && (
          <>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 6 }}>Title</label>
            <input className="input" value={noteTitle} onChange={e => setNoteTitle(e.target.value)} style={{ width: '100%', marginBottom: 12 }} />
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 6 }}>Body</label>
            <textarea
              value={noteBody}
              onChange={e => setNoteBody(e.target.value)}
              rows={8}
              style={{
                width: '100%', padding: '14px', borderRadius: '14px', background: 'var(--bg-tertiary)',
                border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: '0.92rem',
              }}
            />
          </>
        )}

        {saveAs === 'task' && (
          <>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 6 }}>Title</label>
            <input className="input" value={taskTitle} onChange={e => setTaskTitle(e.target.value)} style={{ width: '100%', marginBottom: 12 }} />
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 6 }}>Description</label>
            <textarea
              value={taskDesc}
              onChange={e => setTaskDesc(e.target.value)}
              rows={6}
              style={{
                width: '100%', padding: '14px', borderRadius: '14px', background: 'var(--bg-tertiary)',
                border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: '0.92rem',
              }}
            />
          </>
        )}

        {saveAs === 'expense' && expensesOff && (
          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            Expenses is turned off. Turn it on in Profile to save this as an expense.
          </p>
        )}

        {saveAs === 'expense' && !expensesOff && (
          <>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 6 }}>Title</label>
            <input className="input" value={expTitle} onChange={e => setExpTitle(e.target.value)} style={{ width: '100%', marginBottom: 12 }} />
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 6 }}>Amount (INR)</label>
            <input
              className="input"
              inputMode="decimal"
              value={expAmount}
              onChange={e => setExpAmount(e.target.value)}
              placeholder={suggestedAmount != null ? String(suggestedAmount) : 'Required'}
              style={{ width: '100%', marginBottom: 12 }}
            />
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 6 }}>Merchant</label>
            <input className="input" value={expMerchant} onChange={e => setExpMerchant(e.target.value)} style={{ width: '100%', marginBottom: 12 }} />
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: 6 }}>Notes</label>
            <textarea
              value={expNotes}
              onChange={e => setExpNotes(e.target.value)}
              rows={4}
              style={{
                width: '100%', padding: '14px', borderRadius: '14px', background: 'var(--bg-tertiary)',
                border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: '0.92rem',
              }}
            />
          </>
        )}

        <div className="modal-actions" style={{ marginTop: 18, justifyContent: 'flex-start' }}>
          <button type="button" className="btn secondary" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={save} disabled={saving || (saveAs === 'expense' && expensesOff)}>
            {saving ? 'Saving…' : `Create ${kindLabel}`}
          </button>
        </div>
      </div>
    </div>
  );
}

export function findContactByPhone(
  contacts: ContactHint[],
  address: string,
): ContactHint | null {
  for (const c of contacts) {
    if (c.phone && phonesMatch(c.phone, address)) return c;
  }
  return null;
}
