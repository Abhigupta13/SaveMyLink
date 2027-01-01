import { describe, expect, test } from 'vitest';
import {
  greetingClock, greetingPool, pickJarvisGreeting, resetJarvisGreeting,
} from '@/lib/jarvisGreeting';

const tz = 'Asia/Kolkata';
const at = (iso: string) => new Date(iso);

describe('jarvisGreeting', () => {
  test('late night pool is in play at 2am', () => {
    const clock = greetingClock(at('2027-03-10T02:00:00+05:30'), tz);
    expect(clock.hour).toBe(2);
    const pool = greetingPool(clock);
    expect(pool.some(l => /late|night owl|can't sleep/i.test(l))).toBe(true);
  });

  test('New Year lines land on 1 Jan morning', () => {
    const pool = greetingPool(greetingClock(at('2027-01-01T09:00:00+05:30'), tz));
    expect(pool).toContain("Happy New Year. What's first?");
  });

  test('Friday evening includes Friday lines', () => {
    const pool = greetingPool(greetingClock(at('2027-01-01T18:00:00+05:30'), tz));
    expect(pool).toContain("Friday. What's the plan?");
  });

  test('a pinned roll is a line from that moment pool', () => {
    resetJarvisGreeting();
    const now = at('2027-03-10T09:00:00+05:30');
    const line = pickJarvisGreeting(now, 0, tz);
    expect(greetingPool(greetingClock(now, tz))).toContain(line);
  });

  test('second pick skips the last line', () => {
    resetJarvisGreeting();
    const now = at('2027-03-10T09:00:00+05:30');
    const first = pickJarvisGreeting(now, 0, tz);
    const second = pickJarvisGreeting(now, 0, tz);
    expect(second).not.toBe(first);
  });
});
