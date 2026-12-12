/**
 * What a Card is allowed to store, and what a list or a search hit is allowed to show.
 *
 * Pure on purpose: the action, the screen, and the unit test all agree on one shape.
 * A field marked secret is masked everywhere except the Cards screen, and even there
 * the eye is per field. Search and the project workspace never receive the value.
 */

export const CARD_TYPES = ['payment', 'aadhaar', 'pan', 'voter', 'dl', 'passport', 'custom'] as const;
export type CardType = (typeof CARD_TYPES)[number];

export const NICKNAME_MAX = 80;
export const VALUE_MAX = 500;
export const LABEL_MAX = 40;
export const CUSTOM_MAX = 16;

export interface CardField {
  key: string;
  label: string;
  value: string;
  secret: boolean;
}

export interface CardTemplateField {
  key: string;
  label: string;
  secret: boolean;
  /** The value the list copies, and the one search may reduce to a last-4. */
  primary?: boolean;
  optional?: boolean;
  placeholder?: string;
}

export const CARD_TYPE_META: Record<CardType, { title: string; fields: CardTemplateField[] }> = {
  payment: {
    title: 'Credit / debit',
    fields: [
      { key: 'kind', label: 'Card', secret: false, placeholder: 'Credit or debit' },
      { key: 'holder', label: 'Name on card', secret: false, optional: true, placeholder: 'Name printed on the card' },
      { key: 'number', label: 'Card number', secret: true, primary: true, placeholder: '16 digits' },
      { key: 'expiry', label: 'Expiry', secret: false, optional: true, placeholder: 'MM/YY' },
      { key: 'cvv', label: 'CVV', secret: true, optional: true, placeholder: '3 or 4 digits' },
      { key: 'bank', label: 'Bank', secret: false, optional: true, placeholder: 'Bank name' },
      { key: 'pin', label: 'ATM PIN', secret: true, optional: true, placeholder: 'Optional' },
    ],
  },
  aadhaar: {
    title: 'Aadhaar',
    fields: [
      { key: 'name', label: 'Name', secret: false, optional: true, placeholder: 'Name on the card' },
      { key: 'number', label: 'Aadhaar number', secret: true, primary: true, placeholder: '12 digits' },
      { key: 'dob', label: 'Date of birth', secret: false, optional: true, placeholder: 'As printed' },
      { key: 'gender', label: 'Gender', secret: false, optional: true, placeholder: 'As printed' },
      { key: 'address', label: 'Address', secret: false, optional: true, placeholder: 'As printed' },
    ],
  },
  pan: {
    title: 'PAN',
    fields: [
      { key: 'name', label: 'Name', secret: false, optional: true, placeholder: 'Name on the card' },
      { key: 'number', label: 'PAN', secret: true, primary: true, placeholder: 'ABCDE1234F' },
      { key: 'dob', label: 'Date of birth', secret: false, optional: true, placeholder: 'As printed' },
    ],
  },
  voter: {
    title: 'Voter ID',
    fields: [
      { key: 'name', label: 'Name', secret: false, optional: true, placeholder: 'Name on the card' },
      { key: 'epic', label: 'EPIC number', secret: true, primary: true, placeholder: 'As printed' },
      { key: 'dob', label: 'Date of birth', secret: false, optional: true, placeholder: 'As printed' },
      { key: 'address', label: 'Address', secret: false, optional: true, placeholder: 'As printed' },
    ],
  },
  dl: {
    title: 'Driving licence',
    fields: [
      { key: 'name', label: 'Name', secret: false, optional: true, placeholder: 'Name on the card' },
      { key: 'relation', label: 'Son / daughter / wife of', secret: false, optional: true, placeholder: 'As printed' },
      { key: 'number', label: 'Licence number', secret: true, primary: true, placeholder: 'As printed' },
      { key: 'dob', label: 'Date of birth', secret: false, optional: true, placeholder: 'As printed' },
      { key: 'bloodGroup', label: 'Blood group', secret: false, optional: true, placeholder: 'As printed' },
      { key: 'issueDate', label: 'Issue date', secret: false, optional: true, placeholder: 'As printed' },
      { key: 'validTill', label: 'Valid till', secret: false, optional: true, placeholder: 'As printed' },
      { key: 'address', label: 'Address', secret: false, optional: true, placeholder: 'As printed' },
    ],
  },
  passport: {
    title: 'Passport',
    fields: [
      { key: 'name', label: 'Name', secret: false, optional: true, placeholder: 'Name on the card' },
      { key: 'number', label: 'Passport number', secret: true, primary: true, placeholder: 'As printed' },
      { key: 'dob', label: 'Date of birth', secret: false, optional: true, placeholder: 'As printed' },
      { key: 'expiry', label: 'Date of expiry', secret: false, optional: true, placeholder: 'As printed' },
      { key: 'placeOfIssue', label: 'Place of issue', secret: false, optional: true, placeholder: 'As printed' },
    ],
  },
  custom: { title: 'Custom', fields: [] },
};

export function isCardType(v: unknown): v is CardType {
  return typeof v === 'string' && (CARD_TYPES as readonly string[]).includes(v);
}

export function primaryKey(type: CardType): string | null {
  return CARD_TYPE_META[type].fields.find(f => f.primary)?.key ?? null;
}

const clip = (v: string, max: number) => v.trim().slice(0, max);

function rawValue(fields: unknown, key: string): string {
  if (!Array.isArray(fields)) return '';
  const row = fields.find(f => f && typeof f === 'object' && (f as { key?: unknown }).key === key);
  return typeof (row as { value?: unknown } | undefined)?.value === 'string'
    ? (row as { value: string }).value
    : '';
}

function checkOptional(value: string, ok: (v: string) => string | null, label: string): { value: string; error?: string } {
  const trimmed = value.trim();
  if (!trimmed) return { value: '' };
  const stored = ok(trimmed);
  if (stored === null) return { value: '', error: `${label} does not look right` };
  return { value: stored };
}

function digitsOnly(value: string, min: number, max: number): string | null {
  const digits = value.replace(/[\s-]/g, '');
  if (!new RegExp(`^\\d{${min},${max}}$`).test(digits)) return null;
  return digits;
}

/**
 * Expiry as it is typed. Two month digits gain a slash on their own.
 * A month that cannot be 10–12 (2–9) becomes `0N/` after the first key.
 * Deleting the slash steps back into the month instead of leaving it stuck.
 */
export function formatExpiryInput(next: string, prev = ''): string {
  if (prev.endsWith('/') && next === prev.slice(0, -1)) {
    return prev.replace(/\D/g, '').slice(0, -1);
  }
  let digits = next.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 1 && Number(digits) > 1) digits = `0${digits}`;
  if (digits.length <= 1) return digits;
  if (digits.length === 2) return `${digits}/`;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function expiryOf(value: string): string | null {
  const m = value.trim().match(/^(\d{2})\s*\/\s*(\d{2})$/);
  if (!m) return null;
  const month = Number(m[1]);
  if (month < 1 || month > 12) return null;
  return `${m[1]}/${m[2]}`;
}

function panOf(value: string): string | null {
  const pan = value.replace(/\s+/g, '').toUpperCase();
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan) ? pan : null;
}

function dlNumberOf(value: string): string | null {
  const compact = value.replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z0-9]{8,20}$/.test(compact)) return null;
  return compact;
}

function passportNumberOf(value: string): string | null {
  const compact = value.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z0-9]{6,9}$/.test(compact)) return null;
  return compact;
}

export function blankFields(type: CardType): CardField[] {
  if (type === 'custom') return [{ key: 'f1', label: '', value: '', secret: false }];
  return CARD_TYPE_META[type].fields.map(f => ({ key: f.key, label: f.label, value: '', secret: f.secret }));
}

/** Stored fields plus any template row the person has not filled yet, so edit shows every input. */
export function fieldsForForm(type: CardType, stored: CardField[]): CardField[] {
  if (type === 'custom') return stored.length ? stored.map(f => ({ ...f })) : blankFields('custom');
  const byKey = new Map(stored.map(f => [f.key, f]));
  return CARD_TYPE_META[type].fields.map(f => ({
    key: f.key,
    label: f.label,
    value: byKey.get(f.key)?.value || '',
    secret: f.secret,
  }));
}

export function normalizeCard(
  type: unknown,
  nickname: unknown,
  fields: unknown,
): { ok: true; nickname: string; type: CardType; fields: CardField[] } | { ok: false; error: string } {
  if (!isCardType(type)) return { ok: false, error: 'Pick a card type' };
  const name = clip(typeof nickname === 'string' ? nickname : '', NICKNAME_MAX);
  if (!name) return { ok: false, error: 'Give the card a name' };

  if (type === 'custom') return finishCustom(name, fields);

  const out: CardField[] = [];
  for (const spec of CARD_TYPE_META[type].fields) {
    const raw = rawValue(fields, spec.key);
    let stored = '';
    if (spec.key === 'number' && type === 'payment') {
      const checked = checkOptional(raw, v => digitsOnly(v, 12, 19), spec.label);
      if (checked.error && raw.trim()) return { ok: false, error: 'Card number should be 12 to 19 digits' };
      stored = checked.value;
    } else if (spec.key === 'number' && type === 'aadhaar') {
      const checked = checkOptional(raw, v => digitsOnly(v, 12, 12), spec.label);
      if (raw.trim() && !checked.value) return { ok: false, error: 'Aadhaar number should be 12 digits' };
      stored = checked.value;
    } else if (spec.key === 'number' && type === 'pan') {
      const checked = checkOptional(raw, panOf, spec.label);
      if (raw.trim() && !checked.value) return { ok: false, error: 'PAN should look like ABCDE1234F' };
      stored = checked.value;
    } else if (spec.key === 'number' && type === 'dl') {
      const checked = checkOptional(raw, dlNumberOf, spec.label);
      if (raw.trim() && !checked.value) {
        return { ok: false, error: 'Licence number should be 8 to 20 letters or digits' };
      }
      stored = checked.value;
    } else if (spec.key === 'number' && type === 'passport') {
      const checked = checkOptional(raw, passportNumberOf, spec.label);
      if (raw.trim() && !checked.value) {
        return { ok: false, error: 'Passport number should be 6 to 9 letters or digits' };
      }
      stored = checked.value;
    } else if (spec.key === 'kind') {
      const v = raw.trim().toLowerCase();
      if (!v) stored = '';
      else if (v === 'credit' || v === 'debit') stored = v;
      else return { ok: false, error: 'Choose credit or debit' };
    } else if (spec.key === 'expiry' && type === 'payment') {
      const checked = checkOptional(raw, expiryOf, spec.label);
      if (raw.trim() && !checked.value) return { ok: false, error: 'Expiry should look like MM/YY' };
      stored = checked.value;
    } else if (spec.key === 'expiry' && type === 'passport') {
      stored = clip(raw, 120);
    } else if (spec.key === 'cvv') {
      const checked = checkOptional(raw, v => digitsOnly(v, 3, 4), spec.label);
      if (raw.trim() && !checked.value) return { ok: false, error: 'CVV should be 3 or 4 digits' };
      stored = checked.value;
    } else if (spec.key === 'pin') {
      const checked = checkOptional(raw, v => digitsOnly(v, 4, 6), spec.label);
      if (raw.trim() && !checked.value) return { ok: false, error: 'ATM PIN should be 4 to 6 digits' };
      stored = checked.value;
    } else if (spec.key === 'epic') {
      stored = clip(raw, 32).toUpperCase();
    } else if (spec.key === 'bloodGroup') {
      stored = clip(raw.replace(/\s+/g, ''), 8).toUpperCase();
    } else {
      stored = clip(raw, spec.key === 'address' ? VALUE_MAX : 120);
    }
    if (!stored) continue;
    out.push({ key: spec.key, label: spec.label, value: stored, secret: spec.secret });
  }

  const key = primaryKey(type);
  if (key && !out.some(f => f.key === key)) {
    const label = CARD_TYPE_META[type].fields.find(f => f.key === key)?.label || 'Number';
    return { ok: false, error: `${label} is required` };
  }
  if (type === 'payment' && !out.some(f => f.key === 'kind')) {
    return { ok: false, error: 'Choose credit or debit' };
  }
  return { ok: true, type, nickname: name, fields: out };
}

function finishCustom(
  nickname: string,
  fields: unknown,
): { ok: true; nickname: string; type: 'custom'; fields: CardField[] } | { ok: false; error: string } {
  const normalized = normalizeCustom(fields);
  if ('error' in normalized) return { ok: false, error: normalized.error };
  return { ok: true, type: 'custom', nickname, fields: normalized.fields };
}

function normalizeCustom(fields: unknown): { fields: CardField[] } | { error: string } {
  if (!Array.isArray(fields)) return { error: 'Add at least one field' };
  const out: CardField[] = [];
  const used = new Set<string>();
  for (const row of fields) {
    if (!row || typeof row !== 'object') continue;
    const label = clip(typeof (row as { label?: unknown }).label === 'string' ? (row as { label: string }).label : '', LABEL_MAX);
    const value = clip(typeof (row as { value?: unknown }).value === 'string' ? (row as { value: string }).value : '', VALUE_MAX);
    if (!label && !value) continue;
    if (!label || !value) return { error: 'Each field needs a label and a value' };
    if (out.length >= CUSTOM_MAX) return { error: `A custom card can have ${CUSTOM_MAX} fields` };
    let key = typeof (row as { key?: unknown }).key === 'string' ? (row as { key: string }).key : '';
    if (!/^[a-z][a-z0-9_]{0,23}$/.test(key) || used.has(key)) {
      let n = out.length + 1;
      key = `f${n}`;
      while (used.has(key)) key = `f${++n}`;
    }
    used.add(key);
    out.push({ key, label, value, secret: (row as { secret?: unknown }).secret === true });
  }
  if (!out.length) return { error: 'Add at least one field' };
  return { fields: out };
}

export function primaryField(type: CardType, fields: { key: string; value: string; secret?: boolean }[]) {
  const key = primaryKey(type);
  if (key) return fields.find(f => f.key === key && f.value);
  return fields.find(f => f.value);
}

/** What the list and a search hit may show. Never the full secret. */
export function listHint(type: CardType, fields: { key: string; value: string; secret?: boolean }[]): string {
  const field = primaryField(type, fields);
  if (!field?.value) return '';
  const secret = type === 'custom' ? field.secret === true : true;
  if (!secret) return '';
  const compact = field.value.replace(/\s+/g, '');
  if (compact.length <= 4) return '••••';
  return `•••• ${compact.slice(-4)}`;
}

/** Revealed text on the Cards screen. Grouped so a number is readable; the stored value is what gets copied. */
export function displayValue(type: CardType, field: { key: string; value: string }): string {
  if (type === 'payment' && field.key === 'kind') {
    if (field.value === 'credit') return 'Credit';
    if (field.value === 'debit') return 'Debit';
  }
  if ((type === 'payment' || type === 'aadhaar') && field.key === 'number') {
    return field.value.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
  }
  return field.value;
}

export function maskedValue(value: string): string {
  const compact = value.replace(/\s+/g, '');
  if (compact.length <= 6) return '•'.repeat(Math.max(compact.length, 3));
  return `•••• ${compact.slice(-4)}`;
}
