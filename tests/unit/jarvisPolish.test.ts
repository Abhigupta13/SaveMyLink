import { describe, expect, it } from 'vitest';
import {
  jarvisWriteMakesSense, polishJarvisWrites, polishText, prepareJarvisActions, textMakesSense,
} from '../../src/lib/jarvisPolish';

describe('polishText', () => {
  it('trims fillers and sentence-cases', () => {
    expect(polishText('  um   please call mom  ')).toBe('Call mom');
  });
});

describe('textMakesSense', () => {
  it('accepts short real labels', () => {
    expect(textMakesSense('Call Mom tomorrow')).toBe(true);
    expect(textMakesSense('TV')).toBe(true);
  });

  it('rejects empty and filler-only', () => {
    expect(textMakesSense('')).toBe(false);
    expect(textMakesSense('um uh')).toBe(false);
    expect(textMakesSense('a')).toBe(false);
  });
});

describe('jarvisWriteMakesSense', () => {
  it('passes polished task creates', () => {
    expect(jarvisWriteMakesSense({ type: 'create_task', title: 'Call Mom tomorrow' })).toBe(true);
    expect(jarvisWriteMakesSense({ type: 'create_task', title: 'TV' })).toBe(true);
  });

  it('fails nonsense task creates', () => {
    expect(jarvisWriteMakesSense({ type: 'create_task', title: 'um uh' })).toBe(false);
    expect(jarvisWriteMakesSense({ type: 'create_task', title: '' })).toBe(false);
  });

  it('does not block expenses', () => {
    expect(jarvisWriteMakesSense({ type: 'create_expense', title: 'Coke', amount: 10 })).toBe(true);
  });
});

describe('prepareJarvisActions', () => {
  it('drops bad tasks and flags droppedAllTaskNote', () => {
    const r = prepareJarvisActions([
      { type: 'create_task', title: 'um uh' },
      { type: 'create_expense', title: 'Tea', amount: 20 },
    ]);
    expect(r.droppedAllTaskNote).toBe(true);
    expect(r.actions).toEqual([{ type: 'create_expense', title: 'Tea', amount: 20 }]);
  });

  it('polishes titles', () => {
    const [task] = polishJarvisWrites([{ type: 'create_task', title: 'like buy milk' }]) as { title: string }[];
    expect(task.title).toBe('Buy milk');
  });
});