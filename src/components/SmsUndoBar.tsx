'use client';

import { useEffect } from 'react';

export default function SmsUndoBar({
  message,
  onUndo,
  onDone,
  ms = 5000,
}: {
  message: string;
  onUndo: () => void;
  onDone: () => void;
  ms?: number;
}) {
  useEffect(() => {
    const t = window.setTimeout(onDone, ms);
    return () => window.clearTimeout(t);
  }, [ms, onDone]);

  return (
    <div className="sms-undo-bar" role="status">
      <span>{message}</span>
      <button type="button" className="sms-undo-btn" onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}