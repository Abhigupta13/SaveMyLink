'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Check, Trash2 } from 'lucide-react';

const THRESHOLD = 76;
const MAX_DRAG = 120;

/**
 * Swipe right → green save. Swipe left → red remove from inbox list.
 */
export default function SmsInboxSwipeRow({
  children,
  onSave,
  onDismiss,
  onTap,
  disabled,
  selectionMode,
}: {
  children: ReactNode;
  onSave: () => void;
  onDismiss: () => void;
  onTap?: () => void;
  disabled?: boolean;
  selectionMode?: boolean;
}) {
  const [offset, setOffset] = useState(0);
  const [exiting, setExiting] = useState<'save' | 'dismiss' | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const startX = useRef(0);
  const startY = useRef(0);
  const dragActive = useRef(false);
  const axis = useRef<'h' | 'v' | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const frontRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  const commit = (dir: 'save' | 'dismiss') => {
    setExiting(dir);
    setIsDragging(false);
    dragActive.current = false;
    const width = (rowRef.current?.offsetWidth ?? 320) + 24;
    setOffset(dir === 'save' ? width : -width);
    window.setTimeout(() => {
      if (dir === 'save') onSave();
      else onDismiss();
    }, 240);
  };

  const releaseCapture = () => {
    const el = frontRef.current;
    if (el && pointerIdRef.current != null && el.hasPointerCapture(pointerIdRef.current)) {
      el.releasePointerCapture(pointerIdRef.current);
    }
    pointerIdRef.current = null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled || exiting || selectionMode) return;
    if (e.button !== 0) return;
    startX.current = e.clientX;
    startY.current = e.clientY;
    dragActive.current = true;
    axis.current = null;
    moved.current = false;
    pointerIdRef.current = e.pointerId;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragActive.current || exiting) return;
    const dx = e.clientX - startX.current;
    const dy = e.clientY - startY.current;
    if (!axis.current) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      axis.current = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
      if (axis.current === 'v') {
        dragActive.current = false;
        return;
      }
      setIsDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (axis.current !== 'h') return;
    e.preventDefault();
    moved.current = true;
    const clamped = Math.max(-MAX_DRAG, Math.min(MAX_DRAG, dx));
    setOffset(clamped);
  };

  const onPointerUp = () => {
    releaseCapture();
    const wasDrag = dragActive.current;
    const didMove = moved.current;
    if (!wasDrag && !didMove && !exiting) {
      if (!selectionMode) onTap?.();
      return;
    }
    if (!wasDrag || exiting) return;
    dragActive.current = false;
    setIsDragging(false);
    axis.current = null;
    const o = offset;
    if (o >= THRESHOLD) commit('save');
    else if (o <= -THRESHOLD) commit('dismiss');
    else {
      setOffset(0);
      if (!didMove && !selectionMode) onTap?.();
    }
    moved.current = false;
  };

  const savePulse = Math.min(1, Math.max(0, offset) / THRESHOLD);
  const dismissPulse = Math.min(1, Math.max(0, -offset) / THRESHOLD);

  return (
    <div className="sms-swipe-row" ref={rowRef}>
      <div className="sms-swipe-actions" aria-hidden="true">
        <div
          className="sms-swipe-action save"
          style={{
            opacity: savePulse > 0.05 ? 0.35 + savePulse * 0.65 : 0,
            transform: `scale(${0.92 + savePulse * 0.08})`,
          }}
        >
          <Check size={22} strokeWidth={2.5} />
          <span>Save</span>
        </div>
        <div
          className="sms-swipe-action dismiss"
          style={{
            opacity: dismissPulse > 0.05 ? 0.35 + dismissPulse * 0.65 : 0,
            transform: `scale(${0.92 + dismissPulse * 0.08})`,
          }}
        >
          <Trash2 size={22} strokeWidth={2.5} />
          <span>Remove</span>
        </div>
      </div>
      <div
        ref={frontRef}
        className={`sms-swipe-front${exiting ? ` sms-swipe-exit-${exiting}` : ''}`}
        style={{
          transform: `translateX(${offset}px)`,
          transition: isDragging ? 'none' : 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {children}
      </div>
    </div>
  );
}