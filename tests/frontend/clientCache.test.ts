import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  CLIENT_CACHE,
  cacheGet,
  cacheInvalidateAll,
  cacheInvalidateNamespace,
  cacheIsFresh,
  cacheSet,
} from '@/lib/clientQueryCache';

describe('client query cache', () => {
  afterEach(() => {
    cacheInvalidateAll();
    vi.useRealTimers();
  });

  test('a fresh value is reused, and another namespace is left alone', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T00:00:00Z'));
    cacheSet('notes', 'list', [1]);
    cacheSet('tasks', 'list', [2]);
    expect(cacheGet<number[]>('notes', 'list')?.data).toEqual([1]);
    expect(cacheIsFresh(cacheGet('notes', 'list')!.fetchedAt)).toBe(true);

    cacheInvalidateNamespace('notes');
    expect(cacheGet('notes', 'list')).toBeNull();
    expect(cacheGet<number[]>('tasks', 'list')?.data).toEqual([2]);
  });

  test('past the fresh window it is still returned, and past the max age it is dropped', () => {
    vi.useFakeTimers();
    const start = new Date('2026-06-01T00:00:00Z');
    vi.setSystemTime(start);
    cacheSet('notes', 'list', ['a']);
    const fetchedAt = cacheGet('notes', 'list')!.fetchedAt;

    vi.setSystemTime(start.getTime() + CLIENT_CACHE.freshMs);
    expect(cacheIsFresh(fetchedAt)).toBe(false);
    expect(cacheGet<string[]>('notes', 'list')?.data).toEqual(['a']);

    vi.setSystemTime(start.getTime() + CLIENT_CACHE.maxAgeMs + 1);
    expect(cacheGet('notes', 'list')).toBeNull();
  });

  test('the namespace keeps a bounded number of entries and drops the oldest', () => {
    vi.useFakeTimers();
    const start = new Date('2026-06-01T00:00:00Z').getTime();
    for (let i = 0; i < CLIENT_CACHE.maxEntriesPerNamespace; i++) {
      vi.setSystemTime(start + i * 1000);
      cacheSet('notes', `k${i}`, i);
    }
    vi.setSystemTime(start + 60_000);
    cacheSet('notes', 'newest', 99);
    expect(cacheGet('notes', 'k0')).toBeNull();
    expect(cacheGet<number>('notes', 'k1')?.data).toBe(1);
    expect(cacheGet<number>('notes', 'newest')?.data).toBe(99);

    cacheSet('notes', 'k1', 7);
    expect(cacheGet<number>('notes', 'k1')?.data).toBe(7);
    expect(cacheGet<number>('notes', 'newest')?.data).toBe(99);
  });
});
