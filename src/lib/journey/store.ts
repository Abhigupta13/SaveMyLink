import { normalizeJourney } from './clean';
import type { CleanedJourney } from './types';

const DB_NAME = 'allyouneed-journey';
const STORE = 'journeys';
const VERSION = 4;
export const JOURNEY_SCHEMA_VERSION = 4;

export type StoredJourney = {
  userId: string;
  savedAt: number;
  journey: CleanedJourney;
  hideHomeWork: boolean;
  fromMs: number;
  toMs: number;
  fileMinMs: number;
  fileMaxMs: number;
  schemaVersion: number;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onerror = () => reject(req.error);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'userId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
  });
}

export async function saveJourney(record: StoredJourney): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadJourney(userId: string): Promise<StoredJourney | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(userId);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const row = req.result as StoredJourney | undefined;
      if (!row || row.schemaVersion !== JOURNEY_SCHEMA_VERSION) {
        resolve(null);
        return;
      }
      resolve({
        ...row,
        journey: normalizeJourney(row.journey),
      });
    };
  });
}

export async function deleteJourney(userId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(userId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllJourneys(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}