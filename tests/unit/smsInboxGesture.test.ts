import { describe, expect, test } from 'vitest';
import { smsGestureAxis, smsRowShouldTap } from '@/lib/smsInboxGesture';

describe('smsGestureAxis', () => {
  test('stays pending inside slop', () => {
    expect(smsGestureAxis(0, 0)).toBe(null);
    expect(smsGestureAxis(9, 8)).toBe(null);
  });

  test('locks vertical for a scroll', () => {
    expect(smsGestureAxis(4, 20)).toBe('v');
  });

  test('locks horizontal for a swipe', () => {
    expect(smsGestureAxis(20, 4)).toBe('h');
  });
});

describe('smsRowShouldTap', () => {
  test('a still pointer that started on the row is a tap', () => {
    expect(smsRowShouldTap({ pointerStarted: true, axis: null })).toBe(true);
  });

  test('scroll does not open the message', () => {
    expect(smsRowShouldTap({ pointerStarted: true, axis: 'v' })).toBe(false);
  });

  test('swipe is not a tap', () => {
    expect(smsRowShouldTap({ pointerStarted: true, axis: 'h' })).toBe(false);
  });

  test('pointerup on a row that did not start the gesture is not a tap', () => {
    expect(smsRowShouldTap({ pointerStarted: false, axis: null })).toBe(false);
  });
});
