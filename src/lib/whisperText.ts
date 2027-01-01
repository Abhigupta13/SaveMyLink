/**
 * Groq Whisper verbose_json cleanup for Jarvis questions.
 * Silence and our own prompt leak through as "speech"; drop that before askJarvis.
 */

export type WhisperSegment = {
  text?: string;
  no_speech_prob?: number;
  avg_logprob?: number;
  compression_ratio?: number;
};

const AMARA = /subtitles?\s+by\s+(the\s+)?amara(\.org)?(\s+community)?/i;
const TRANSCRIBE_IN = /^\s*transcribe\s+in\s+(d+evanagari|latin|english|hindi)\b/i;
const DEAR_FRIEND = /pass the word on to your dear friend/i;
const PERSO_ARABIC = /[\u0600-\u06FF]/;

export function isPersoArabic(text: string): boolean {
  return PERSO_ARABIC.test(text);
}

export function keepWhisperSegment(seg: WhisperSegment): boolean {
  const cr = seg.compression_ratio ?? 0;
  if (cr > 2.4) return false;
  const nsp = seg.no_speech_prob ?? 0;
  const alp = seg.avg_logprob ?? 0;
  if (nsp > 0.6 && alp < -0.5) return false;
  return true;
}

function isPhantomSentence(raw: string): boolean {
  const t = raw.trim();
  if (!t) return true;
  if (AMARA.test(t)) return true;
  if (DEAR_FRIEND.test(t)) return true;
  if (TRANSCRIBE_IN.test(t)) return true;
  return false;
}

/** Drop subtitle credits and prompt-echo sentences; keep a real question beside them. */
export function stripWhisperPhantoms(text: string): string {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/);
  return sentences.filter(s => !isPhantomSentence(s)).join(' ').replace(/\s+/g, ' ').trim();
}

export function cleanWhisperText(text: string, segments?: WhisperSegment[]): string {
  const raw = segments?.length
    ? segments.filter(keepWhisperSegment).map(s => s.text ?? '').join(' ')
    : text;
  return stripWhisperPhantoms(raw);
}
