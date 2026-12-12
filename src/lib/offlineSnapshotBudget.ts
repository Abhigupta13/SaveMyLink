/** Pure helpers for offline list snapshots — testable without Capacitor. */

export const MAX_SNAPSHOT_BYTES = 50 * 1024 * 1024;
export const NOTE_HTML_CAP = 2 * 1024;

export type SnapshotKind = 'cards' | 'notes' | 'tasks' | 'expenses' | 'links' | 'locker';

export const SNAPSHOT_KINDS: SnapshotKind[] = ['cards', 'notes', 'tasks', 'expenses', 'links', 'locker'];

export type SnapshotEnvelope<T = unknown> = {
  v: 1;
  kind: SnapshotKind;
  vault: '0' | '1';
  savedAt: string;
  hash: string;
  data: T;
};

function pick(row: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (row[k] !== undefined) out[k] = row[k];
  }
  return out;
}

export function byteLenUtf8(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return new Blob([text]).size;
}

/** Stable JSON for hashing — keys sorted one level deep on objects. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const o = v as Record<string, unknown>;
      const sorted: Record<string, unknown> = {};
      for (const k of Object.keys(o).sort()) sorted[k] = o[k];
      return sorted;
    }
    return v;
  });
}

export async function payloadHash(data: unknown): Promise<string> {
  const text = stableStringify(data);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return `fallback-${h}`;
}

export function capNoteHtml(html: string, cap = NOTE_HTML_CAP): string {
  if (!html || html.length <= cap) return html || '';
  return `${html.slice(0, cap)}<!-- truncated -->`;
}

export function sanitizeCardsForSnapshot(cards: unknown[]): unknown[] {
  return (cards || []).map((c) =>
    pick(c as Record<string, unknown>, ['_id', 'type', 'nickname', 'fields', 'isPrivate']),
  );
}

export function sanitizeNotesForSnapshot(notes: unknown[]): unknown[] {
  return (notes || []).map((n) => {
    const row = pick(n as Record<string, unknown>, ['_id', 'title', 'body', 'content', 'isPrivate', 'updatedAt']);
    if (typeof row.body === 'string') row.body = capNoteHtml(row.body);
    if (typeof row.content === 'string') row.content = capNoteHtml(row.content as string);
    return row;
  });
}

export function sanitizeTasksForSnapshot(tasks: unknown[]): unknown[] {
  return (tasks || []).map((t) =>
    pick(t as Record<string, unknown>, ['_id', 'title', 'dueAt', 'completed', 'isPrivate']),
  );
}

export function sanitizeExpensesForSnapshot(data: unknown): unknown {
  if (Array.isArray(data)) {
    return data.map((e) =>
      pick(e as Record<string, unknown>, ['_id', 'title', 'amount', 'date', 'category', 'flow', 'isPrivate', 'merchant']),
    );
  }
  const o = data as { expenses?: unknown[]; period?: string } | null;
  if (o && Array.isArray(o.expenses)) {
    return { period: o.period, expenses: sanitizeExpensesForSnapshot(o.expenses) as unknown[] };
  }
  return data;
}

export function sanitizeLinksForSnapshot(links: unknown[]): unknown[] {
  return (links || [])
    .slice(0, 50)
    .map((l) => pick(l as Record<string, unknown>, ['_id', 'title', 'url', 'isFavorite', 'isPrivate']));
}

export function sanitizeLockerForSnapshot(docs: unknown[]): unknown[] {
  return (docs || []).map((d) =>
    pick(d as Record<string, unknown>, ['_id', 'name', 'type', 'url', 'folder', 'mimeType', 'size', 'isPrivate']),
  );
}

/** Normalize whatever a client passed into the stored shape for one kind. */
export function sanitizeSnapshotPayload(kind: SnapshotKind, data: unknown): unknown {
  if (data == null) return data;
  switch (kind) {
    case 'cards': {
      const arr = Array.isArray(data) ? data : (data as { cards?: unknown[] }).cards;
      return Array.isArray(arr) ? sanitizeCardsForSnapshot(arr) : data;
    }
    case 'notes': {
      const arr = Array.isArray(data) ? data : (data as { notes?: unknown[] }).notes;
      return Array.isArray(arr) ? sanitizeNotesForSnapshot(arr) : data;
    }
    case 'tasks': {
      const arr = Array.isArray(data) ? data : (data as { tasks?: unknown[] }).tasks;
      return Array.isArray(arr) ? sanitizeTasksForSnapshot(arr) : data;
    }
    case 'expenses':
      return sanitizeExpensesForSnapshot(data);
    case 'links': {
      const arr = Array.isArray(data) ? data : (data as { links?: unknown[] }).links;
      return Array.isArray(arr) ? sanitizeLinksForSnapshot(arr) : data;
    }
    case 'locker': {
      const arr = Array.isArray(data) ? data : (data as { docs?: unknown[] }).docs;
      return Array.isArray(arr) ? sanitizeLockerForSnapshot(arr) : data;
    }
    default:
      return data;
  }
}

export type SnapshotPart = { kind: SnapshotKind; vault: '0' | '1'; data: unknown };

/**
 * Shrink payloads so the combined UTF-8 JSON stays under MAX_SNAPSHOT_BYTES.
 * Priority: keep cards; drop links, expenses, notes, locker, then tasks.
 */
export async function fitPartsToBudget(parts: SnapshotPart[]): Promise<SnapshotPart[]> {
  let working = parts.map((p) => ({
    ...p,
    data: sanitizeSnapshotPayload(p.kind, p.data),
  }));

  const measure = async () => {
    const envelopes = await Promise.all(
      working.map(async (p) => ({
        v: 1 as const,
        kind: p.kind,
        vault: p.vault,
        savedAt: new Date().toISOString(),
        hash: await payloadHash(p.data),
        data: p.data,
      })),
    );
    return byteLenUtf8(JSON.stringify(envelopes));
  };

  let bytes = await measure();
  if (bytes <= MAX_SNAPSHOT_BYTES) return working;

  const dropOrder: SnapshotKind[] = ['links', 'expenses', 'notes', 'locker', 'tasks'];
  for (const kind of dropOrder) {
    working = working.filter((p) => p.kind !== kind);
    bytes = await measure();
    if (bytes <= MAX_SNAPSHOT_BYTES) return working;
  }

  for (const p of working) {
    if (p.kind === 'notes' && Array.isArray(p.data)) {
      const notes = p.data as unknown[];
      p.data = notes.slice(0, Math.max(20, Math.floor(notes.length / 2)));
    }
  }
  bytes = await measure();
  if (bytes <= MAX_SNAPSHOT_BYTES) return working;

  working = working.filter((p) => p.kind === 'cards');
  return working;
}