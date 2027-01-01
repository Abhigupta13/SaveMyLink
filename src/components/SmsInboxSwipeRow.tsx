'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Trash2 } from 'lucide-react';
import {
  SMS_LONG_PRESS_MS,
  smsGestureAxis,
  smsRowShouldTap,
  type SmsGestureAxis,
} from '@/lib/smsInboxGesture';

const THRESHOLD = 76;
const MAX_DRAG = 120;

/**
 * Swipe right → green save. Swipe left → red remove from inbox list.
 * Vertical movement and pointer cancel never count as a tap (scroll must not open a message).
 */
export default function SmsInboxSwipeRow({
  children,
  onSave,
  onDismiss,
  onTap,
  onLongPress,
  disabled,
  selectionMode,
}: {
  children: ReactNode;
  onSave: () => void;
  onDismiss: () => void;
  onTap?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  selectionMode?: boolean;
}) {
  const [offset, setOffset] = useState(0);
  const [exiting, setExiting] = useState<'save' | 'dismiss' | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const startX = useRef(0);
  const startY = useRef(0);
  const offsetRef = useRef(0);
  const dragActive = useRef(false);
  const axis = useRef<SmsGestureAxis>(null);
  const pointerIdRef = useRef<number | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const frontRef = useRef<HTMLDivElement>(null);
  const longPressTimer = useRef<number | null>(null);
  const longPressFired = useRef(false);
  const bound = useRef(false);
  const exitingRef = useRef(false);
  const latest = useRef({ onTap, onSave, onDismiss, onLongPress, selectionMode, disabled });
  latest.current = { onTap, onSave, onDismiss, onLongPress, selectionMode, disabled };

  const applyOffset = (n: number) => {
    offsetRef.current = n;
    setOffset(n);
  };

  const clearLongPress = () => {
    if (longPressTimer.current != null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const onWinMoveRef = useRef<(e: PointerEvent) => void>(() => {});
  const onWinUpRef = useRef<(e: PointerEvent, cancelled: boolean) => void>(() => {});
  const onWinMove = useRef((e: PointerEvent) => onWinMoveRef.current(e)).current;
  const onWinUp = useRef((e: PointerEvent) => onWinUpRef.current(e, false)).current;
  const onWinCancel = useRef((e: PointerEvent) => onWinUpRef.current(e, true)).current;

  const unbindWindow = () => {
    if (!bound.current) return;
    bound.current = false;
    window.removeEventListener('pointermove', onWinMove);
    window.removeEventListener('pointerup', onWinUp);
    window.removeEventListener('pointercancel', onWinCancel);
  };

  const releaseCapture = () => {
    const el = frontRef.current;
    if (el && pointerIdRef.current != null && el.hasPointerCapture(pointerIdRef.current)) {
      el.releasePointerCapture(pointerIdRef.current);
    }
    pointerIdRef.current = null;
  };

  onWinMoveRef.current = (e: PointerEvent) => {
    if (!dragActive.current || exitingRef.current) return;
    if (pointerIdRef.current != null && e.pointerId !== pointerIdRef.current) return;
    const dx = e.clientX - startX.current;
    const dy = e.clientY - startY.current;
    if (!axis.current) {
      axis.current = smsGestureAxis(dx, dy);
      if (!axis.current) return;
      if (axis.current === 'v' || latest.current.selectionMode || latest.current.disabled) {
        clearLongPress();
        return;
      }
      setIsDragging(true);
      const el = frontRef.current;
      if (el && pointerIdRef.current != null) {
        try { el.setPointerCapture(pointerIdRef.current); } catch { /* released */ }
      }
    }
    if (axis.current !== 'h' || latest.current.selectionMode) {
      clearLongPress();
      return;
    }
    e.preventDefault();
    clearLongPress();
    applyOffset(Math.max(-MAX_DRAG, Math.min(MAX_DRAG, dx)));
  };

  onWinUpRef.current = (e: PointerEvent, cancelled: boolean) => {
    if (pointerIdRef.current != null && e.pointerId !== pointerIdRef.current) return;
    releaseCapture();
    const started = dragActive.current;
    const currentAxis = axis.current ?? smsGestureAxis(e.clientX - startX.current, e.clientY - startY.current);
    const firedLong = longPressFired.current;
    const o = offsetRef.current;
    dragActive.current = false;
    axis.current = null;
    setIsDragging(false);
    clearLongPress();
    unbindWindow();

    if (!started || exitingRef.current) return;
    if (cancelled || firedLong) {
      applyOffset(0);
      return;
    }
    if (currentAxis === 'h' && !latest.current.selectionMode) {
      if (o >= THRESHOLD) {
        commit('save');
        return;
      }
      if (o <= -THRESHOLD) {
        commit('dismiss');
        return;
      }
      applyOffset(0);
      return;
    }
    applyOffset(0);
    if (smsRowShouldTap({ pointerStarted: started, axis: currentAxis })) {
      latest.current.onTap?.();
    }
  };

  const commit = (dir: 'save' | 'dismiss') => {
    exitingRef.current = true;
    setExiting(dir);
    setIsDragging(false);
    dragActive.current = false;
    const width = (rowRef.current?.offsetWidth ?? 320) + 24;
    applyOffset(dir === 'save' ? width : -width);
    window.setTimeout(() => {
      if (dir === 'save') latest.current.onSave();
      else latest.current.onDismiss();
    }, 240);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (latest.current.disabled || exitingRef.current) return;
    if (e.button !== 0) return;
    startX.current = e.clientX;
    startY.current = e.clientY;
    dragActive.current = true;
    axis.current = null;
    longPressFired.current = false;
    pointerIdRef.current = e.pointerId;
    applyOffset(0);
    if (!bound.current) {
      bound.current = true;
      window.addEventListener('pointermove', onWinMove, { passive: false });
      window.addEventListener('pointerup', onWinUp);
      window.addEventListener('pointercancel', onWinCancel);
    }
    if (!latest.current.selectionMode && latest.current.onLongPress) {
      longPressTimer.current = window.setTimeout(() => {
        longPressFired.current = true;
        longPressTimer.current = null;
        applyOffset(0);
        latest.current.onLongPress?.();
      }, SMS_LONG_PRESS_MS);
    }
  };

  useEffect(() => () => {
    clearLongPress();
    unbindWindow();
  }, []);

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
      >
        {children}
      </div>
    </div>
  );
}
