import { describe, expect, test } from 'vitest';
import {
  emptySpeechGate, jarvisSpeechDetected, meterSpeech, shouldUploadClip,
  SPEECH_GAP_CAP_MS, SUSTAINED_SPEECH_MS, speechGateSpoke, tickSpeechGate,
} from '@/lib/jarvisMic';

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

  test('one loud frame is not sustained speech', () => {
    let g = emptySpeechGate();
    g = tickSpeechGate(g, true, 0);
    g = tickSpeechGate(g, false, SPEECH_GAP_CAP_MS + 20);
    expect(speechGateSpoke(g)).toBe(false);
  });

  test('250ms of voiced frames counts as speech', () => {
    let g = emptySpeechGate();
    g = tickSpeechGate(g, true, 0);
    for (let t = 16; t <= SUSTAINED_SPEECH_MS + 16; t += 16) g = tickSpeechGate(g, true, t);
    expect(speechGateSpoke(g)).toBe(true);
  });

  test('an 80ms gap does not reset sustain', () => {
    let g = emptySpeechGate();
    for (let t = 0; t <= 160; t += 16) g = tickSpeechGate(g, true, t);
    g = tickSpeechGate(g, false, 160 + 80);
    g = tickSpeechGate(g, true, 160 + 80);
    expect(g.voicedMs).toBe(240);
    g = tickSpeechGate(g, true, 160 + 80 + 16);
    expect(speechGateSpoke(g)).toBe(true);
  });

  test('only silence, cap, or tap after speech uploads', () => {
    expect(shouldUploadClip(false, 'silence')).toBe(false);
    expect(shouldUploadClip(false, 'cap')).toBe(false);
    expect(shouldUploadClip(true, 'discard')).toBe(false);
    expect(shouldUploadClip(true, 'silence')).toBe(true);
    expect(shouldUploadClip(true, 'cap')).toBe(true);
    expect(shouldUploadClip(true, 'tap')).toBe(true);
  });
});