'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useDialog } from '@/components/ui/useDialog';

export default function Sheet({
  open,
  onClose,
  title,
  ariaLabel,
  children,
  showGrip = true,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  ariaLabel?: string;
  children: ReactNode;
  showGrip?: boolean;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  useDialog(open, onClose);

  useEffect(() => {
    if (open) sheetRef.current?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <div className="sheet-overlay" role="presentation" onClick={onClose}>
      <div
        ref={sheetRef}
        className="sheet"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel || title || 'Dialog'}
        onClick={e => e.stopPropagation()}
      >
        {showGrip && <div className="sheet-grip" aria-hidden />}
        <div className="sheet-head">
          {title ? <h2>{title}</h2> : <span style={{ flex: 1 }} />}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}