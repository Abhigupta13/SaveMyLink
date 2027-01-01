import { isJarvisWriteAction } from '@/lib/jarvisWriteConfirm';

const LEADING_FILLERS = /^(um+|uh+|like|so|please|jarvis|hey jarvis|hey|okay|ok|eh|ah+|hmm+)\b[,.\s]*/i;

const FILLER_WORDS = new Set([
  'um', 'uh', 'like', 'so', 'please', 'jarvis', 'hey', 'okay', 'ok', 'eh', 'ah', 'hmm', 'umm', 'uhh',
]);

export const JARVIS_ASK_AGAIN_TASK = 'I didn\'t catch that — what should the task be?';
export const JARVIS_ASK_AGAIN_NOTE = 'I didn\'t catch that — what should the note say?';

const TASK_NOTE_TYPES = new Set([
  'create_task', 'update_task', 'create_note', 'update_note',
]);

function isTaskNoteWrite(a: unknown): boolean {
  return !!a && typeof (a as { type?: string }).type === 'string'
    && TASK_NOTE_TYPES.has((a as { type: string }).type);
}

export function polishText(raw: unknown): string {
  let s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  let prev = '';
  while (prev !== s) {
    prev = s;
    s = s.replace(LEADING_FILLERS, '').trim();
  }
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function polishFields(a: Record<string, unknown>): Record<string, unknown> {
  const out = { ...a };
  const strFields = ['title', 'description', 'text', 'name', 'merchant', 'notes', 'appendDescription', 'appendText', 'appendNote', 'note'];
  for (const key of strFields) {
    if (typeof out[key] === 'string') out[key] = polishText(out[key]);
  }
  return out;
}

/** Clean titles and bodies on every write action. Does not drop actions. */
export function polishJarvisWrites(actions: unknown[]): unknown[] {
  if (!Array.isArray(actions)) return [];
  return actions.map(a => {
    if (!isJarvisWriteAction(a)) return a;
    return polishFields(a as Record<string, unknown>);
  });
}

function wordsOnly(s: string): string[] {
  return s.toLowerCase().replace(/[^\w\s']/g, ' ').split(/\s+/).filter(Boolean);
}

/** True when a string is a real label, not just fillers or noise. */
export function textMakesSense(label: string): boolean {
  const s = label.trim();
  if (s.length < 2) return false;
  const words = wordsOnly(s);
  if (!words.length) return false;
  if (words.every(w => FILLER_WORDS.has(w))) return false;
  return true;
}

function labelForTaskNoteSense(a: { type?: string; title?: unknown; text?: unknown }): string {
  switch (a.type) {
    case 'create_task':
      return String(a.title ?? '');
    case 'update_task':
      return a.title !== undefined && a.title !== null ? String(a.title) : '';
    case 'create_note':
      return String(a.title || '').trim() || String(a.text || '').slice(0, 200);
    case 'update_note':
      if (a.title !== undefined && a.title !== null && String(a.title).trim()) return String(a.title);
      if (a.text !== undefined && a.text !== null && String(a.text).trim()) return String(a.text).slice(0, 200);
      return '';
    default:
      return '';
  }
}

/** Task/note create/update needs a sensible title or body; deletes always pass. */
export function jarvisWriteMakesSense(a: unknown): boolean {
  if (!isJarvisWriteAction(a)) return true;
  if (!isTaskNoteWrite(a)) return true;
  const action = a as { type?: string; title?: unknown; text?: unknown; id?: unknown };
  if (action.type === 'update_task' && action.title === undefined) return true;
  if (action.type === 'update_note' && action.title === undefined && action.text === undefined) return true;
  const label = labelForTaskNoteSense(action);
  if (!label) return action.type?.startsWith('update_') ?? false;
  return textMakesSense(label);
}

export type PreparedJarvisActions = {
  actions: unknown[];
  hadTaskNoteWrite: boolean;
  droppedAllTaskNote: boolean;
};

/** Polish, then drop task/note writes that still do not make sense. */
export function prepareJarvisActions(actions: unknown[]): PreparedJarvisActions {
  const polished = polishJarvisWrites(actions);
  const hadTaskNoteWrite = polished.some(isTaskNoteWrite);
  const filtered = polished.filter(a => jarvisWriteMakesSense(a));
  const stillHasTaskNote = filtered.some(isTaskNoteWrite);
  const droppedAllTaskNote = hadTaskNoteWrite && !stillHasTaskNote;
  return { actions: filtered, hadTaskNoteWrite, droppedAllTaskNote };
}