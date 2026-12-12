'use client';

/**
 * Last-loaded personal lists on the device for offline read (Android Filesystem + web IndexedDB).
 * One file per kind per vault; 50 MB combined budget — see offlineSnapshotBudget.ts.
 */

import { isNativeApp } from '@/lib/nativeBridge';
import {
  fitPartsToBudget,
  MAX_SNAPSHOT_BYTES,
  type SnapshotEnvelope,
  type SnapshotKind,
  byteLenUtf8,
  payloadHash,
  sanitizeSnapshotPayload,
  SNAPSHOT_KINDS,
  type SnapshotPart,
} from '@/lib/offlineSnapshotBudget';

const IDB_NAME = 'allyouneed-offline-snapshot';
const IDB_STORE = 'snapshots';
const IDB_VERSION = 1;

const FS_DIR = 'offline-snapshot';
const PREF_ACTIVE = 'offline_snapshot_active';
const PREF_USER = 'offline_snapshot_user';
const PREF_PIN_HASH = 'offline_snapshot_pin_hash';

const inFlight = new Set<string>();
const lastHashByKey = new Map<string, string>();

function fileKey(userId: string, vault: '0' | '1', kind: SnapshotKind): string {
  return `${userId}/vault-${vault}/${kind}.json`;
}

function idbKey(userId: string, vault: '0' | '1', kind: SnapshotKind): string {
  return `${userId}:${vault}:${kind}`;
}

function inflightKey(userId: string, vault: '0' | '1', kind: SnapshotKind): string {
  return fileKey(userId, vault, kind);
}

async function shouldPersistOnNativeFilesystem(): Promise<boolean> {
  return isNativeApp();
}

async function setPrefsActive(userId: string | null): Promise<void> {
  try {
    const { Preferences } = await import('@capacitor/preferences');
    if (!userId) {
      await Preferences.remove({ key: PREF_ACTIVE });
      await Preferences.remove({ key: PREF_USER });
      return;
    }
    await Preferences.set({ key: PREF_ACTIVE, value: '1' });
    await Preferences.set({ key: PREF_USER, value: userId });
  } catch {
    try {
      if (!userId) {
        localStorage.removeItem(PREF_ACTIVE);
        localStorage.removeItem(PREF_USER);
      } else {
        localStorage.setItem(PREF_ACTIVE, '1');
        localStorage.setItem(PREF_USER, userId);
      }
    } catch { /* private mode */ }
  }
}

/** Used by capacitor-web shell to route offline cold start. */
export async function readOfflineSnapshotActiveFlag(): Promise<{ active: boolean; userId: string | null }> {
  try {
    const { Preferences } = await import('@capacitor/preferences');
    const active = await Preferences.get({ key: PREF_ACTIVE });
    const user = await Preferences.get({ key: PREF_USER });
    if (active.value === '1' && user.value) return { active: true, userId: user.value };
  } catch { /* fall through */ }
  try {
    if (localStorage.getItem(PREF_ACTIVE) === '1') {
      return { active: true, userId: localStorage.getItem(PREF_USER) };
    }
  } catch { /* private mode */ }
  return { active: false, userId: null };
}

export async function persistOfflinePinHash(userId: string, pin: string): Promise<void> {
  const hash = await hashPin(userId, pin);
  try {
    const { Preferences } = await import('@capacitor/preferences');
    await Preferences.set({ key: PREF_PIN_HASH, value: `${userId}:${hash}` });
  } catch {
    try {
      localStorage.setItem(PREF_PIN_HASH, `${userId}:${hash}`);
    } catch { /* private mode */ }
  }
}

export async function clearOfflinePinHash(): Promise<void> {
  try {
    const { Preferences } = await import('@capacitor/preferences');
    await Preferences.remove({ key: PREF_PIN_HASH });
  } catch {
    try {
      localStorage.removeItem(PREF_PIN_HASH);
    } catch { /* private mode */ }
  }
}

export async function verifyOfflinePin(userId: string, pin: string): Promise<boolean> {
  let stored: string | null = null;
  try {
    const { Preferences } = await import('@capacitor/preferences');
    const { value } = await Preferences.get({ key: PREF_PIN_HASH });
    stored = value;
  } catch {
    try {
      stored = localStorage.getItem(PREF_PIN_HASH);
    } catch { /* private mode */ }
  }
  if (!stored || !stored.startsWith(`${userId}:`)) return false;
  const expected = stored.slice(userId.length + 1);
  const hash = await hashPin(userId, pin);
  return hash === expected;
}

async function hashPin(userId: string, pin: string): Promise<string> {
  const text = `${userId}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return text;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onerror = () => reject(req.error);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
  });
}

async function idbPut(key: string, envelope: SnapshotEnvelope): Promise<void> {
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
    tx.objectStore(IDB_STORE).put({ key, envelope, bytes: byteLenUtf8(JSON.stringify(envelope)) });
  });
}

async function idbGet(key: string): Promise<SnapshotEnvelope | null> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => {
      db.close();
      const row = req.result as { envelope?: SnapshotEnvelope } | undefined;
      resolve(row?.envelope ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

async function idbDeletePrefix(userId: string): Promise<void> {
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        const k = String(cursor.key);
        if (k.startsWith(`${userId}:`)) cursor.delete();
        cursor.continue();
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function fsWrite(path: string, text: string): Promise<void> {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
  const dir = path.split('/').slice(0, -1).join('/');
  try {
    await Filesystem.mkdir({ path: dir, directory: Directory.Data, recursive: true });
  } catch { /* exists */ }
  await Filesystem.writeFile({
    path,
    directory: Directory.Data,
    data: text,
    encoding: Encoding.UTF8,
  });
}

async function fsRead(path: string): Promise<string | null> {
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const res = await Filesystem.readFile({ path, directory: Directory.Data, encoding: Encoding.UTF8 });
    return typeof res.data === 'string' ? res.data : null;
  } catch {
    return null;
  }
}

async function fsDeleteUser(userId: string): Promise<void> {
  try {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const root = `${FS_DIR}/${userId}`;
    for (const vault of ['0', '1'] as const) {
      for (const kind of SNAPSHOT_KINDS) {
        try {
          await Filesystem.deleteFile({
            path: `${root}/vault-${vault}/${kind}.json`,
            directory: Directory.Data,
          });
        } catch { /* missing */ }
      }
    }
  } catch { /* native unavailable */ }
}

function prepareData(kind: SnapshotKind, data: unknown): unknown {
  return sanitizeSnapshotPayload(kind, data);
}

async function collectCurrentParts(
  userId: string,
  vault: '0' | '1',
  kind: SnapshotKind,
  nextData: unknown,
): Promise<SnapshotPart[]> {
  const parts: SnapshotPart[] = [];
  for (const k of SNAPSHOT_KINDS) {
    let data: unknown = k === kind ? nextData : null;
    if (k !== kind) {
      const env = await readListSnapshotEnvelope(userId, vault, k);
      data = env?.data ?? null;
    }
    if (data == null) continue;
    parts.push({ kind: k, vault, data: prepareData(k, data) });
  }
  return parts;
}

async function readListSnapshotEnvelope(
  userId: string,
  vault: '0' | '1',
  kind: SnapshotKind,
): Promise<SnapshotEnvelope | null> {
  if (await shouldPersistOnNativeFilesystem()) {
    const text = await fsRead(`${FS_DIR}/${fileKey(userId, vault, kind)}`);
    if (!text) return null;
    try {
      return JSON.parse(text) as SnapshotEnvelope;
    } catch {
      return null;
    }
  }
  return idbGet(idbKey(userId, vault, kind));
}

export async function readListSnapshot<T>(
  userId: string,
  vault: '0' | '1',
  kind: SnapshotKind,
): Promise<{ data: T; savedAt: string } | null> {
  const env = await readListSnapshotEnvelope(userId, vault, kind);
  if (!env) return null;
  return { data: env.data as T, savedAt: env.savedAt };
}

export async function persistListSnapshot(
  userId: string,
  vault: '0' | '1',
  kind: SnapshotKind,
  data: unknown,
): Promise<void> {
  if (!userId || typeof window === 'undefined') return;
  const key = inflightKey(userId, vault, kind);
  if (inFlight.has(key)) return;
  inFlight.add(key);

  try {
    const prepared = prepareData(kind, data);
    const hash = await payloadHash(prepared);
    if (lastHashByKey.get(key) === hash) return;

    const parts = await collectCurrentParts(userId, vault, kind, prepared);
    const fitted = await fitPartsToBudget(parts);

    let total = 0;
    const toWrite: { vault: '0' | '1'; kind: SnapshotKind; envelope: SnapshotEnvelope }[] = [];
    for (const p of fitted) {
      const envelope: SnapshotEnvelope = {
        v: 1,
        kind: p.kind,
        vault: p.vault,
        savedAt: new Date().toISOString(),
        hash: await payloadHash(p.data),
        data: p.data,
      };
      const bytes = byteLenUtf8(JSON.stringify(envelope));
      if (total + bytes > MAX_SNAPSHOT_BYTES) continue;
      total += bytes;
      toWrite.push({ vault: p.vault, kind: p.kind, envelope });
    }

    if (!(await shouldPersistOnNativeFilesystem())) {
      for (const row of toWrite) {
        await idbPut(idbKey(userId, row.vault, row.kind), row.envelope);
        lastHashByKey.set(inflightKey(userId, row.vault, row.kind), row.envelope.hash);
      }
    } else {
      for (const row of toWrite) {
        const path = `${FS_DIR}/${fileKey(userId, row.vault, row.kind)}`;
        await fsWrite(path, JSON.stringify(row.envelope));
        lastHashByKey.set(inflightKey(userId, row.vault, row.kind), row.envelope.hash);
      }
    }

    if (toWrite.length) await setPrefsActive(userId);
  } catch (err) {
    console.error('persistListSnapshot failed:', err);
  } finally {
    inFlight.delete(key);
  }
}

/** Drop snapshots for one account (sign-out / switch). */
export async function clearOfflineSnapshots(userId: string): Promise<void> {
  if (!userId) return;
  lastHashByKey.clear();
  await fsDeleteUser(userId);
  if (!(await shouldPersistOnNativeFilesystem())) {
    await idbDeletePrefix(userId).catch(() => {});
  }
  const { userId: activeUser } = await readOfflineSnapshotActiveFlag();
  if (activeUser === userId) {
    await setPrefsActive(null);
    await clearOfflinePinHash();
  }
}

export async function clearOfflineVaultPrivate(userId: string): Promise<void> {
  for (const kind of SNAPSHOT_KINDS) {
    const k = inflightKey(userId, '1', kind);
    lastHashByKey.delete(k);
    if (await shouldPersistOnNativeFilesystem()) {
      try {
        const { Filesystem, Directory } = await import('@capacitor/filesystem');
        await Filesystem.deleteFile({
          path: `${FS_DIR}/${fileKey(userId, '1', kind)}`,
          directory: Directory.Data,
        });
      } catch { /* missing */ }
    } else {
      const db = await openIdb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(idbKey(userId, '1', kind));
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
      });
    }
  }
  await clearOfflinePinHash();
}

export async function listOfflineSnapshotMeta(
  userId: string,
): Promise<{ kind: SnapshotKind; vault: '0' | '1'; savedAt: string }[]> {
  const out: { kind: SnapshotKind; vault: '0' | '1'; savedAt: string }[] = [];
  for (const vault of ['0', '1'] as const) {
    for (const kind of SNAPSHOT_KINDS) {
      const env = await readListSnapshotEnvelope(userId, vault, kind);
      if (env) out.push({ kind, vault, savedAt: env.savedAt });
    }
  }
  return out;
}