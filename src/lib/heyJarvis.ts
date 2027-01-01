/** Profile-controlled wake phrase. Absent on the user reads as off. */
export const HEY_JARVIS_MODES = ['off', 'open', 'running'] as const;
export type HeyJarvisMode = (typeof HEY_JARVIS_MODES)[number];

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
 * Open only on an explicit wake + name ("hey jarvis", "ok jarvis").
 * Bare "jarvis", "hello jarvis", and random speech before the name must not open the panel.
 */
export function matchesHeyJarvis(transcript: string): boolean {
  const folded = fold(transcript);
  if (!folded) return false;
  const tokens = folded.split(' ');
  if (tokens.length < 2) return false;
  if (!WAKE_PREFIXES.has(tokens[0])) return false;
  const until = Math.min(tokens.length, 4);
  for (let i = 1; i < until; i++) {
    if (isJarvisToken(tokens[i])) return true;
  }
  return false;
}
