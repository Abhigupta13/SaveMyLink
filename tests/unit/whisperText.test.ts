import { describe, expect, test } from 'vitest';
import { cleanWhisperText, keepWhisperSegment, stripWhisperPhantoms } from '@/lib/whisperText';

const LOOP = 'Transcribe in Ddevanagari, and pass the word on to your dear friend. Transcribe in Ddevanagari, and pass the word on to your dear friend. Transcribe in Ddevanagari. Transcribe in Latin. Transcribe in Ddevanagari. Transcribe in Ddevanagari.';

describe('whisperText', () => {
  test('drops the looping Transcribe-in echo', () => {
    expect(stripWhisperPhantoms(LOOP)).toBe('');
    expect(cleanWhisperText(LOOP)).toBe('');
  });

  test('drops Amara subtitle credits', () => {
    expect(stripWhisperPhantoms('Subtitles by the Amara.org community')).toBe('');
  });

  test('keeps a real question next to an echo', () => {
    expect(stripWhisperPhantoms("What's on my calendar today? Transcribe in Latin.")).toBe(
      "What's on my calendar today?",
    );
  });

  test('drops no-speech and high-compression segments', () => {
    expect(keepWhisperSegment({ text: 'hmm', no_speech_prob: 0.9, avg_logprob: -0.8 })).toBe(false);
    expect(keepWhisperSegment({ text: 'aa aa aa', compression_ratio: 3 })).toBe(false);
    expect(keepWhisperSegment({ text: 'hello', no_speech_prob: 0.1, avg_logprob: -0.2, compression_ratio: 1.2 })).toBe(true);
  });

  test('empty after filters is empty text, not an error', () => {
    const text = cleanWhisperText('hmm', [
      { text: 'hmm', no_speech_prob: 0.9, avg_logprob: -0.9 },
    ]);
    expect(text).toBe('');
  });
});
