/** Screens a person can hide from Profile. Absent means showing. Records are never deleted. */
export const HIDEABLE = ['expenses', 'mom', 'projects', 'cards', 'import', 'journey'] as const;
export type HideableFeature = (typeof HIDEABLE)[number];

export const FEATURE_META: Record<HideableFeature, { title: string; desc: string }> = {
  expenses: { title: 'Expenses', desc: 'Track spending, investment and waste' },
  mom: { title: 'Meetings', desc: 'Record a meeting and get the summary and tasks' },
  projects: { title: 'Projects', desc: 'Groups that share work with the people you choose' },
  cards: { title: 'Cards', desc: 'IDs and payment cards, ready to copy' },
  import: { title: 'Import', desc: 'Bring in bookmarks and files' },
  journey: { title: 'My Journey', desc: 'Replay Timeline on a map and save a Reel' },
};

export function isHideable(v: unknown): v is HideableFeature {
  return typeof v === 'string' && (HIDEABLE as readonly string[]).includes(v);
}

/** Stable allow-list order. Anything else in the array is dropped. */
export function normalizeHidden(raw: unknown): HideableFeature[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set(raw.filter(isHideable));
  return HIDEABLE.filter(f => set.has(f));
}

export function isHiddenFeature(hidden: readonly string[] | null | undefined, feature: HideableFeature) {
  return !!hidden?.includes(feature);
}

/**
 * Which hideable screen a path belongs to. Query strings are ignored.
 * `/projects/abc/print` is still Projects. Everything else is not hideable.
 */
export function featureForHref(href: string): HideableFeature | null {
  const path = href.split('?')[0].replace(/\/+$/, '') || '/';
  if (path === '/expenses' || path.startsWith('/expenses/')) return 'expenses';
  if (path === '/mom' || path.startsWith('/mom/')) return 'mom';
  if (path === '/projects' || path.startsWith('/projects/')) return 'projects';
  if (path === '/cards' || path.startsWith('/cards/')) return 'cards';
  if (path === '/import' || path.startsWith('/import/')) return 'import';
  if (path === '/journey' || path.startsWith('/journey/')) return 'journey';
  return null;
}

export function featureOffError(feature: HideableFeature) {
  return `${FEATURE_META[feature].title} is turned off. Turn it on in Profile.`;
}
