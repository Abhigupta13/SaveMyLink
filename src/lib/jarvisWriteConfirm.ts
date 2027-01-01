/** Which Jarvis action types change the vault. */

export const JARVIS_WRITE_TYPES = new Set([
  'create_task', 'update_task', 'delete_task',
  'create_note', 'update_note', 'delete_note',
  'create_expense', 'update_expense', 'delete_expense',
  'create_contact', 'update_contact',
  'create_project', 'update_project', 'delete_project',
  'delete_link', 'delete_contact', 'delete_mom',
  'save_link', 'update_link',
]);

export function isJarvisWriteAction(a: unknown): a is { type: string } {
  return !!a && typeof (a as any).type === 'string' && JARVIS_WRITE_TYPES.has((a as any).type);
}

const norm = (text: string) => text.trim().toLowerCase().replace(/[^\w\s']/g, ' ').replace(/\s+/g, ' ');

/** User accepted a shared-group write on the confirm sheet (voice or text). */
export function jarvisIsConfirm(text: string): boolean {
  const t = norm(text);
  if (!t || jarvisIsDecline(text)) return false;
  if (/^(yes|yeah|yep|yup|ok|okay|confirm|confirmed|sure|right)\.?$/.test(t)) return true;
  if (/\bconfirm(ed)?\s*(it|that)?\b/.test(t) && /\b(yes|yeah|yep|go ahead|do it|ok|okay|sure)\b/.test(t)) return true;
  return /\b(yes|yeah|yep|yup|confirm|confirmed|go ahead|do it|okay|ok|correct|right|sounds good|please do|go for it|absolutely|that s right|you re right|you are right)\b/.test(t);
}

/** User cancelled outright (not a revision with new numbers or titles). */
export function jarvisIsDecline(text: string): boolean {
  const raw = text.trim();
  const t = norm(text);
  if (!t) return false;
  if (/^(no|nope|cancel|stop|wait)\.?$/.test(t)) return true;
  if (/\b(never mind|nevermind|don t do|do not do it|that s wrong|that is wrong|not that one)\b/.test(t)) return true;
  if (/^no\b/i.test(raw) && raw.length < 48 && !/\d{3,}/.test(raw)) return true;
  return false;
}

export function jarvisDoneLine(created: { detail?: string; title?: string }[]): string {
  if (!created.length) return 'Done — I couldn’t apply that after all.';
  const bits = created.map(c => c.detail || c.title).filter(Boolean);
  if (bits.length === 1) return `Yes — ${bits[0]}.`;
  return `Yes — done: ${bits.join('; ')}.`;
}