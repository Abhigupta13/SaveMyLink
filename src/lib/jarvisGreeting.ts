/**
 * One spoken line when Jarvis opens. Time of day and a few calendar beats pick the pool;
 * a roll picks the line so it is not the same "What's up?" every time.
 */

import { DEFAULT_TZ } from '@/lib/time';

export type GreetingClock = {
  hour: number;
  weekday: number; // 0 Sun … 6 Sat, matching Date#getDay
  month: number;   // 1–12
  day: number;
};

const ANY = [
  "What's up?",
  "Hey. What's the move?",
  "I'm listening.",
  "Hit me.",
  "Kya scene hai?",
  "Boliye.",
];

const LATE = [
  "You're up late. What's up?",
  "Night owl. I'm here.",
  "Can't sleep, or can't stop?",
];

const MORNING = [
  "Morning. What's first?",
  "Good morning. What's cooking?",
  "Fresh day. What do you need?",
];

const AFTERNOON = [
  "Afternoon. What's up?",
  "Hey. What can I do?",
  "Right — let's go.",
];

const EVENING = [
  "Evening. How's the day?",
  "Wrapping up, or one more thing?",
  "Hey. What's left?",
];

const WEEKEND = [
  "Weekend. Slow day or a list?",
  "Off-day energy. What's up?",
  "Weekend. What's the play?",
];

const FRIDAY = [
  "Friday. What's the plan?",
  "Almost there. What do you need?",
];

const MONDAY = [
  "Monday. Let's make a dent.",
  "New week. What's first?",
];

const NEW_YEAR = [
  "Happy New Year. What's first?",
  "New year, same Jarvis. What's up?",
];

export function greetingClock(now: Date, timeZone = DEFAULT_TZ): GreetingClock {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: 'numeric',
    hour12: false,
    weekday: 'short',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value || '';
  const weekdayName = get('weekday').slice(0, 3);
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(weekdayName);
  return {
    hour: Number(get('hour')) % 24,
    weekday: weekday < 0 ? 0 : weekday,
    month: Number(get('month')),
    day: Number(get('day')),
  };
}

export function greetingPool(clock: GreetingClock): string[] {
  const { hour, weekday, month, day } = clock;
  const lines = [...ANY];
  if (month === 1 && day === 1) lines.push(...NEW_YEAR);
  if (hour < 5) lines.push(...LATE);
  else if (hour < 12) lines.push(...MORNING);
  else if (hour < 17) lines.push(...AFTERNOON);
  else if (hour < 22) lines.push(...EVENING);
  else lines.push(...LATE);
  if (weekday === 5 && hour >= 16) lines.push(...FRIDAY);
  if (weekday === 0 || weekday === 6) lines.push(...WEEKEND);
  if (weekday === 1 && hour < 12) lines.push(...MONDAY);
  return lines;
}

let last = '';

export function pickJarvisGreeting(now = new Date(), roll = Math.random(), timeZone = DEFAULT_TZ): string {
  const pool = greetingPool(greetingClock(now, timeZone));
  const fresh = pool.filter(line => line !== last);
  const list = fresh.length ? fresh : pool;
  const i = Math.min(list.length - 1, Math.max(0, Math.floor(roll * list.length)));
  last = list[i];
  return last;
}

/** Tests only — so two cases do not leak through the last-line skip. */
export function resetJarvisGreeting() {
  last = '';
}
