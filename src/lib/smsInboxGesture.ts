export const SMS_GESTURE_SLOP_PX = 10;
export const SMS_LONG_PRESS_MS = 520;

export type SmsGestureAxis = 'h' | 'v' | null;

/** Lock axis only after the pointer has left the tap slop. */
export function smsGestureAxis(dx: number, dy: number, slop = SMS_GESTURE_SLOP_PX): SmsGestureAxis {
  if (Math.abs(dx) < slop && Math.abs(dy) < slop) return null;
  return Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
}

/** A row opens only when this pointer started on it and never left the slop. */
export function smsRowShouldTap(opts: {
  pointerStarted: boolean;
  axis: SmsGestureAxis;
}): boolean {
  return opts.pointerStarted && opts.axis === null;
}
