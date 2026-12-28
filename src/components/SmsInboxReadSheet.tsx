'use client';

import { X } from 'lucide-react';
import type { SmsInboxRow } from '@/lib/native/smsInbox';
import { formatDay } from '@/lib/time';
import { suggestAmountFromSms } from '@/lib/smsParse';
import { initialFor } from '@/lib/avatar';
import { useMemo } from 'react';

export default function SmsInboxReadSheet({
  message,
  senderLabel,
  onClose,
  onSave,
  onRemove,
}: {
  message: SmsInboxRow;
  senderLabel: string;
  onClose: () => void;
  onSave: () => void;
  onRemove: () => void;
}) {
  const when = useMemo(() => formatDay(new Date(message.date).toISOString()), [message.date]);
  const amountHint = useMemo(() => suggestAmountFromSms(message.body), [message.body]);

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal sheet sms-detail-sheet" role="dialog" onClick={e => e.stopPropagation()}>
        <div className="sheet-head">
          <div className="sms-detail-head">
            <span className="sms-row-avatar" aria-hidden="true">{initialFor(senderLabel, message.address)}</span>
            <div>
              <h2 className="modal-title sms-detail-title">{senderLabel}</h2>
              <p className="sms-detail-meta">{when}{message.address ? ` · ${message.address}` : ''}</p>
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {amountHint != null && <p className="sms-amount-pill">₹{amountHint.toLocaleString('en-IN')}</p>}
        <pre className="sms-detail-body">{message.body}</pre>
        <div className="sms-read-actions">
          <button type="button" className="btn primary" onClick={onSave}>Save</button>
          <button type="button" className="btn secondary danger-outline" onClick={onRemove}>Remove</button>
        </div>
      </div>
    </div>
  );
}