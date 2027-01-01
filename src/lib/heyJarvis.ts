/** Profile-controlled wake phrase. Absent on the user reads as off. */
export const HEY_JARVIS_MODES = ['off', 'open', 'running'] as const;
export type HeyJarvisMode = (typeof HEY_JARVIS_MODES)[number];

export type HeyJarvisUnavailableReason = 'model' | 'android' | 'mic';

export function normalizeHeyJarvis(raw: unknown): HeyJarvisMode {
  return typeof raw === 'string' && (HEY_JARVIS_MODES as readonly string[]).includes(raw)
    ? (raw as HeyJarvisMode)
    : 'off';
}

/** Strip punctuation so "hey, jarvis" still matches. */
function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const WAKE_PREFIXES = new Set(['hey', 'hay', 'ok', 'okay', 'oi', 'oye']);
const JARVIS_FORMS = ['jarvis', 'jarves', 'jarwis', 'jarwees', 'djarvis'];

function isJarvisToken(token: string): boolean {
  return JARVIS_FORMS.some(j => token === j || token.startsWith(j));
}

/**
 * Open on an explicit wake + name ("hey jarvis", "ok jarvis") anywhere in the utterance.
 * Bare "jarvis", "hello jarvis", and unrelated speech must not open the panel.
 */
export function matchesHeyJarvis(transcript: string): boolean {
  const folded = fold(transcript);
  if (!folded) return false;
  const tokens = folded.split(' ');
  if (tokens.length < 2) return false;
  for (let i = 0; i < tokens.length - 1; i++) {
    if (!WAKE_PREFIXES.has(tokens[i])) continue;
    const until = Math.min(tokens.length, i + 4);
    for (let j = i + 1; j < until; j++) {
      if (isJarvisToken(tokens[j])) return true;
    }
  }
  return false;
}

export function heyJarvisUnavailableMessage(reason: HeyJarvisUnavailableReason): string {
  if (reason === 'android') return 'Hey Jarvis needs Android 12 or newer on your phone.';
  if (reason === 'mic') return 'Allow the microphone to use Hey Jarvis.';
  return 'Download the English voice on your phone to use Hey Jarvis.';
}