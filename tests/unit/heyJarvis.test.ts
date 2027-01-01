import { describe, test, expect } from 'vitest';
import { matchesHeyJarvis, normalizeHeyJarvis } from '@/lib/heyJarvis';

describe('normalizeHeyJarvis', () => {
  test('absent or junk is off', () => {
    expect(normalizeHeyJarvis(undefined)).toBe('off');
    expect(normalizeHeyJarvis('nope')).toBe('off');
  });

  test('allows listed modes', () => {
    expect(normalizeHeyJarvis('open')).toBe('open');
    expect(normalizeHeyJarvis('running')).toBe('running');
  });
});

describe('matchesHeyJarvis', () => {
  test('hey jarvis and variants', () => {
    expect(matchesHeyJarvis('Hey Jarvis')).toBe(true);
    expect(matchesHeyJarvis('hey, jarvis!')).toBe(true);
    expect(matchesHeyJarvis('ok jarvis')).toBe(true);
  });

  test('bare jarvis does not wake', () => {
    expect(matchesHeyJarvis('jarvis')).toBe(false);
    expect(matchesHeyJarvis('Jarvis')).toBe(false);
  });

  test('ignores unrelated speech', () => {
    expect(matchesHeyJarvis('what time is it')).toBe(false);
    expect(matchesHeyJarvis('')).toBe(false);
  });

  test('does not wake on jarvis without hey/ok', () => {
    expect(matchesHeyJarvis('hello jarvis')).toBe(false);
    expect(matchesHeyJarvis('the jarvis')).toBe(false);
    expect(matchesHeyJarvis('is jarvis ready')).toBe(false);
  });
});