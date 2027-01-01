import { describe, expect, it } from 'vitest';
import { jarvisDoneLine, jarvisIsConfirm, jarvisIsDecline, isJarvisWriteAction } from '../../src/lib/jarvisWriteConfirm';

describe('jarvisIsConfirm', () => {
  it('detects yes for shared confirm sheet', () => {
    expect(jarvisIsConfirm('yes go ahead')).toBe(true);
    expect(jarvisIsConfirm('yeah')).toBe(true);
  });

  it('does not treat decline as confirm', () => {
    expect(jarvisIsConfirm('no')).toBe(false);
    expect(jarvisIsDecline('no')).toBe(true);
  });
});

describe('jarvisDoneLine', () => {
  it('summarizes one saved item', () => {
    expect(jarvisDoneLine([{ detail: 'Task added: Call Mom' }])).toContain('Call Mom');
  });
});

describe('isJarvisWriteAction', () => {
  it('includes task writes', () => {
    expect(isJarvisWriteAction({ type: 'create_task', title: 'x' })).toBe(true);
    expect(isJarvisWriteAction({ type: 'navigate', path: '/tasks' })).toBe(false);
  });
});