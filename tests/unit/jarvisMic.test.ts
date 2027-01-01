import { describe, expect, test } from 'vitest';
import { jarvisSpeechDetected, meterSpeech } from '@/lib/jarvisMic';

describe('jarvisMic', () => {
  test('silent buffer is not speech', () => {
    const buf = new Uint8Array(128).fill(128);
    const { peak, rms } = meterSpeech(buf);
    expect(jarvisSpeechDetected(peak, rms)).toBe(false);
  });

  test('strong frame counts as speech', () => {
    const buf = new Uint8Array(128);
    for (let i = 0; i < buf.length; i++) buf[i] = i % 2 === 0 ? 160 : 96;
    const { peak, rms } = meterSpeech(buf);
    expect(jarvisSpeechDetected(peak, rms)).toBe(true);
  });

  test('low hiss does not count as speech', () => {
    const buf = new Uint8Array(128);
    for (let i = 0; i < buf.length; i++) buf[i] = 128 + (i % 3);
    const { peak, rms } = meterSpeech(buf);
    expect(peak).toBeLessThan(14);
    expect(jarvisSpeechDetected(peak, rms)).toBe(false);
  });
});