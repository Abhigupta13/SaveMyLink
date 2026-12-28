'use client';

import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Calendar, FolderOpen, StickyNote } from 'lucide-react';

export type QuickAddKind = 'task' | 'project' | 'note';

/**
 * Shared composer shell for tasks, projects, and in-workspace notes. The leading marker matches
 * what the saved row will look like — checkbox outline, folder, or sticky note — so the card
 * reads as "the next item in the list" rather than a generic form.
 */
export default function QuickAdd({
  kind,
  titleLabel,
  placeholder,
  title,
  onTitleChange,
  titleDisabled,
  titleId: titleIdProp,
  onSubmit,
  submitLabel,
  submitBusy,
  submitDisabled,
  canSubmit = (t) => !!t.trim(),
  onEmptySubmit,
  body,
  options,
  optionsExtra,
  footer,
  'data-tour': dataTour,
  className,
  style,
}: {
  kind: QuickAddKind;
  titleLabel: string;
  placeholder: string;
  title: string;
  onTitleChange: (next: string) => void;
  titleDisabled?: boolean;
  titleId?: string;
  onSubmit: (e: FormEvent) => void | Promise<void>;
  submitLabel: string;
  submitBusy?: boolean;
  submitDisabled?: boolean;
  /** When false on submit, title is focused instead of calling the handler's early return. */
  canSubmit?: (title: string) => boolean;
  onEmptySubmit?: () => void;
  body?: ReactNode;
  /** Chips, due, private — sits in the footer beside submit when `optionsExtra` is absent. */
  options?: ReactNode;
  /** Full-width rows above the footer (assignee pickers). */
  optionsExtra?: ReactNode;
  /** Replaces the default footer (options + submit). */
  footer?: ReactNode;
  'data-tour'?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const autoId = useId();
  const titleId = titleIdProp || `quick-add-title-${autoId}`;
  const titleRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit(title)) {
      onEmptySubmit?.();
      titleRef.current?.focus();
      return;
    }
    void onSubmit(e);
  };

  const submitOff = submitDisabled || submitBusy;
  const ready = canSubmit(title);

  return (
    <form
      onSubmit={handleSubmit}
      className={`quick-add quick-add--${kind}${className ? ` ${className}` : ''}`}
      data-tour={dataTour}
      style={style}
    >
      <div className="quick-add-main">
        <QuickAddLead kind={kind} />
        <input
          ref={titleRef}
          id={titleId}
          type="text"
          className="quick-add-title"
          aria-label={titleLabel}
          placeholder={placeholder}
          value={title}
          onChange={e => onTitleChange(e.target.value)}
          disabled={titleDisabled}
          autoComplete="off"
          spellCheck
        />
        {!options && !optionsExtra && !body && !footer && (
          <button
            type="submit"
            className="btn-primary quick-add-submit quick-add-submit--inline"
            disabled={submitOff}
            aria-disabled={submitOff}
          >
            {submitBusy ? `${submitLabel}…` : submitLabel}
          </button>
        )}
      </div>

      {body && <div className="quick-add-body">{body}</div>}
      {optionsExtra && <div className="quick-add-extra">{optionsExtra}</div>}

      {footer ?? (
        (options || body || optionsExtra) && (
          <div className="quick-add-foot">
            {options && <div className="quick-add-options">{options}</div>}
            <button
              type="submit"
              className="btn-primary quick-add-submit"
              disabled={submitOff}
              aria-disabled={submitOff}
              style={{ opacity: ready && !submitOff ? 1 : undefined }}
            >
              {submitBusy ? `${submitLabel}…` : submitLabel}
            </button>
          </div>
        )
      )}
    </form>
  );
}

function QuickAddLead({ kind }: { kind: QuickAddKind }) {
  if (kind === 'task') {
    return <span className="quick-add-lead task-check" aria-hidden="true" />;
  }
  if (kind === 'project') {
    return (
      <span className="quick-add-lead quick-add-lead-icon" aria-hidden="true">
        <FolderOpen size={18} />
      </span>
    );
  }
  return (
    <span className="quick-add-lead quick-add-lead-icon" aria-hidden="true">
      <StickyNote size={18} />
    </span>
  );
}

/**
 * Due datetime for quick-add rows. Collapsed to a chip until opened; empty blur collapses again.
 */
export function DueField({
  value,
  onChange,
  id: idProp,
}: {
  value: string;
  onChange: (next: string) => void;
  id?: string;
}) {
  const autoId = useId();
  const id = idProp || `quick-add-due-${autoId}`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(() => !!value);

  const reveal = () => {
    setOpen(true);
    queueMicrotask(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      try {
        el.showPicker?.();
      } catch {
        /* unsupported */
      }
    });
  };

  const onBlur = () => {
    if (!value) setOpen(false);
  };

  if (!open && !value) {
    return (
      <button type="button" className="quick-add-chip" onClick={reveal}>
        <Calendar size={14} aria-hidden="true" />
        Due date
      </button>
    );
  }

  return (
    <input
      ref={inputRef}
      id={id}
      className="field quick-add-due"
      type="datetime-local"
      aria-label="Due date and time"
      value={value}
      onChange={e => onChange(e.target.value)}
      onBlur={onBlur}
      style={{ color: value ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
    />
  );
}

/** View-only replacement for a group's task composer. */
export function QuickAddReadonly({ message }: { message: string }) {
  return (
    <p className="quick-add-readonly" role="status">
      {message}
    </p>
  );
}