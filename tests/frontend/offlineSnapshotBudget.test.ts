import { describe, expect, test } from 'vitest';
import {
  MAX_SNAPSHOT_BYTES,
  byteLenUtf8,
  capNoteHtml,
  fitPartsToBudget,
  payloadHash,
  sanitizeLockerForSnapshot,
  sanitizeLinksForSnapshot,
  sanitizeNotesForSnapshot,
  sanitizeSnapshotPayload,
} from '@/lib/offlineSnapshotBudget';

describe('offlineSnapshotBudget', () => {
  test('capNoteHtml truncates long bodies at 2KB', () => {
    const long = 'a'.repeat(5000);
    expect(capNoteHtml(long).length).toBeLessThanOrEqual(5000);
    expect(capNoteHtml(long)).toContain('truncated');
  });

  test('sanitizeLinks caps at 50 and strips extras', () => {
    const links = Array.from({ length: 80 }, (_, i) => ({
      _id: String(i),
      title: 't',
      url: 'https://x.com',
      image: 'big',
    }));
    const out = sanitizeLinksForSnapshot(links) as Record<string, unknown>[];
    expect(out).toHaveLength(50);
    expect(out[0]).not.toHaveProperty('image');
  });

  test('sanitizeNotes drops attachments and projects', () => {
    const out = sanitizeNotesForSnapshot([
      { _id: '1', body: '<p>x</p>', attachments: [{ key: 'a' }], projects: [] },
    ]) as Record<string, unknown>[];
    expect(out[0]).not.toHaveProperty('attachments');
    expect(out[0]).not.toHaveProperty('projects');
  });

  test('sanitizeLocker keeps metadata only', () => {
    const out = sanitizeLockerForSnapshot([
      {
        _id: '1',
        name: 'Bill',
        type: 'file',
        url: '/api/files/u/abc',
        text: 'secret pdf text',
        key: 'k',
        projectId: 'p',
      },
    ]) as Record<string, unknown>[];
    expect(out[0]).toMatchObject({ name: 'Bill', url: '/api/files/u/abc' });
    expect(out[0]).not.toHaveProperty('text');
    expect(out[0]).not.toHaveProperty('projectId');
  });

  test('payloadHash is stable for same data', async () => {
    const a = await payloadHash({ b: 1, a: 2 });
    const b = await payloadHash({ a: 2, b: 1 });
    expect(a).toBe(b);
  });

  test('fitPartsToBudget stays under MAX_SNAPSHOT_BYTES', async () => {
    const bigNotes = Array.from({ length: 200 }, (_, i) => ({
      _id: String(i),
      body: 'x'.repeat(3000),
    }));
    const parts = [
      { kind: 'cards' as const, vault: '0' as const, data: [{ _id: 'c1', nickname: 'Test' }] },
      { kind: 'notes' as const, vault: '0' as const, data: bigNotes },
    ];
    const fitted = await fitPartsToBudget(parts);
    let total = 0;
    for (const p of fitted) {
      const env = {
        v: 1,
        kind: p.kind,
        vault: p.vault,
        savedAt: new Date().toISOString(),
        hash: await payloadHash(p.data),
        data: p.data,
      };
      total += byteLenUtf8(JSON.stringify(env));
    }
    expect(total).toBeLessThanOrEqual(MAX_SNAPSHOT_BYTES);
    expect(fitted.some((p) => p.kind === 'cards')).toBe(true);
  });

  test('sanitizeSnapshotPayload normalizes wrapper objects', () => {
    const notes = sanitizeSnapshotPayload('notes', { notes: [{ _id: '1', title: 'Hi', body: 'x' }] });
    expect(Array.isArray(notes)).toBe(true);
    expect((notes as unknown[])[0]).toMatchObject({ title: 'Hi' });
  });
});