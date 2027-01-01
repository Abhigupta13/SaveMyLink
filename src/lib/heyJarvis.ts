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

const WAKE_PREFIXES = ['hey', 'ok', 'okay', 'he', 'hay', 'oi', 'oye', 'sun', 'listen'];
const JARVIS_FORMS = ['jarvis', 'jarves', 'jarwis', 'jarwees', 'djarvis'];

function hasJarvisToken(folded: string): boolean {
  const tokens = folded.split(' ');
  return tokens.some(t => JARVIS_FORMS.some(j => t === j || t.startsWith(j))) || folded.includes('jarvis');
}

function hasWakePrefix(folded: string): boolean {
  const tokens = folded.split(' ');
  if (!tokens.length) return false;
  return WAKE_PREFIXES.some(p => tokens[0] === p || tokens[0].startsWith(p));
}

/** True when the transcript is meant to open Jarvis — not bare "jarvis" alone. */
export function matchesHeyJarvis(transcript: string): boolean {
  const folded = fold(transcript);
  if (!folded) return false;
  if (!hasJarvisToken(folded)) return false;
  if (hasWakePrefix(folded)) return true;
  if (folded.startsWith('jarvis ') || folded === 'jarvis') return false;
  // "hello jarvis", "excuse me jarvis"
  const idx = folded.indexOf('jarvis');
  if (idx > 0) {
    const before = folded.slice(0, idx).trim();
    if (before.length >= 2) return true;
  }
  return false;
}