import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  consumeShareFlow,
  linksAddParams,
  markShareFlow,
  stashPendingShare,
  takePendingShare,
} from '@/lib/shareIntent';

function memoryStorage() {
  const mem = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => mem.get(key) ?? null,
    setItem: (key: string, value: string) => { mem.set(key, value); },
    removeItem: (key: string) => { mem.delete(key); },
  });
}

describe('share sheet handoff', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('a pending link survives until it is taken once', () => {
    memoryStorage();
    stashPendingShare({ url: 'https://example.com/a', title: 'A note' });
    expect(takePendingShare()).toEqual({ url: 'https://example.com/a', title: 'A note' });
    expect(takePendingShare()).toBeNull();
  });

  test('a broken stash and a blocked storage do not throw', () => {
    memoryStorage();
    sessionStorage.setItem('pendingShareIntent', '{');
    expect(takePendingShare()).toBeNull();

    vi.stubGlobal('sessionStorage', {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('denied'); },
      removeItem: () => { throw new Error('denied'); },
    });
    expect(() => stashPendingShare({ url: 'https://example.com' })).not.toThrow();
    expect(takePendingShare()).toBeNull();
    expect(consumeShareFlow()).toBe(false);
  });

  test('the add-link query carries the url, and the title only when it adds something', () => {
    const params = new URLSearchParams(linksAddParams('https://example.com/a?x=1', 'Saved'));
    expect(params.get('add')).toBe('1');
    expect(params.get('url')).toBe('https://example.com/a?x=1');
    expect(params.get('title')).toBe('Saved');

    const same = new URLSearchParams(linksAddParams('https://example.com', 'https://example.com'));
    expect(same.get('title')).toBeNull();
    expect(new URLSearchParams(linksAddParams('https://example.com', 'x'.repeat(400))).get('title')).toHaveLength(300);
  });

  test('the share flow flag is consumed once', () => {
    memoryStorage();
    expect(consumeShareFlow()).toBe(false);
    markShareFlow();
    expect(consumeShareFlow()).toBe(true);
    expect(consumeShareFlow()).toBe(false);
  });
});
