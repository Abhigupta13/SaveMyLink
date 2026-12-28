'use client';

const DISMISSED_ROOT = 'sms_inbox_dismissed';
const SWIPE_HINT_ROOT = 'sms_inbox_swiped';
const MAX = 500;

function scopedKey(root: string, userId: string) {
  return `${root}:${userId}`;
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const { Preferences } = await import('@capacitor/preferences');
    const { value } = await Preferences.get({ key });
    if (!value) return fallback;
    return JSON.parse(value) as T;
  } catch {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  const payload = JSON.stringify(value);
  try {
    const { Preferences } = await import('@capacitor/preferences');
    await Preferences.set({ key, value: payload });
  } catch {
    try {
      localStorage.setItem(key, payload);
    } catch { /* private mode */ }
  }
}

export async function getDismissedDeviceIds(userId: string): Promise<Set<string>> {
  const rows = await readJson<string[]>(scopedKey(DISMISSED_ROOT, userId), []);
  return new Set(Array.isArray(rows) ? rows : []);
}

export async function markDeviceDismissed(userId: string, deviceId: string): Promise<void> {
  const key = scopedKey(DISMISSED_ROOT, userId);
  const rows = await readJson<string[]>(key, []);
  const next = rows.filter(id => id !== deviceId);
  next.push(deviceId);
  await writeJson(key, next.slice(-MAX));
}

export async function unmarkDeviceDismissed(userId: string, deviceId: string): Promise<void> {
  const key = scopedKey(DISMISSED_ROOT, userId);
  const rows = await readJson<string[]>(key, []);
  await writeJson(key, rows.filter(id => id !== deviceId));
}

export async function hasUsedSmsSwipe(userId: string): Promise<boolean> {
  return !!(await readJson<boolean>(scopedKey(SWIPE_HINT_ROOT, userId), false));
}

export async function setUsedSmsSwipe(userId: string): Promise<void> {
  await writeJson(scopedKey(SWIPE_HINT_ROOT, userId), true);
}

/** Migrate legacy global keys from older builds into a user-scoped list once. */
export async function migrateLegacySmsInboxLocal(userId: string): Promise<void> {
  const scoped = scopedKey(DISMISSED_ROOT, userId);
  const existing = await readJson<string[]>(scoped, []);
  if (existing.length) return;
  try {
    const legacy = await readJson<string[]>('sms_dismissed_ids', []);
    if (legacy.length) await writeJson(scoped, legacy.slice(-MAX));
  } catch { /* ignore */ }
  try {
    const { value } = await (await import('@capacitor/preferences')).Preferences.get({ key: 'sms_dismissed_ids' });
    if (value && !existing.length) {
      const parsed = JSON.parse(value) as string[];
      if (Array.isArray(parsed) && parsed.length) await writeJson(scoped, parsed.slice(-MAX));
    }
  } catch { /* ignore */ }
}