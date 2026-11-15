/**
 * Turn text read off a card photo into the fields the form already knows.
 * Only a value that matches the shape of that field is returned. A miss stays blank
 * so the person can type it. The photo itself is never part of this result.
 */

import { CUSTOM_MAX, LABEL_MAX, NICKNAME_MAX, VALUE_MAX, type CardField, type CardType } from '@/lib/cardFields';
import { knownBank } from '@/lib/cardFace';

export interface CardScan {
  values: Record<string, string>;
  nickname: string;
  custom: CardField[];
}

const EMPTY: CardScan = { values: {}, nickname: '', custom: [] };

const NOISE = /\b(visa|mastercard|master\s*card|rupay|amex|american express|bank|debit|credit|valid|thru|through|expir\w*|platinum|signature|classic|gold|world|infinite|customer|card|electron|cvv|cvc|atm|chip|contactless|member|since|government|govt|india|uidai|income|tax|department|permanent|account|election|commission|elector|identity|epic|address|male|female|transgender)\b/i;
const NAME_WORD = /^[A-Za-z][A-Za-z.'-]{0,30}$/;

function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function linesOf(text: string): string[] {
  return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
}

function luhnOk(digits: string): boolean {
  if (!/^\d{12,19}$/.test(digits)) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function findCardNumber(text: string): string {
  const flat = text.replace(/\n/g, ' ');
  // Groups stay separate from a nearby expiry. A space before "08/28" must not extend the number.
  const patterns = [
    /\d{12,19}/g,
    /\d{4}(?:[ -]{1,2}\d{4}){2,3}/g,
    /\d{4}[ -]{1,2}\d{6}[ -]{1,2}\d{5}/g,
  ];
  const found: string[] = [];
  for (const re of patterns) {
    for (const match of flat.match(re) || []) {
      const digits = match.replace(/\D/g, '');
      if (luhnOk(digits)) found.push(digits);
    }
  }
  return found.find(h => h.length === 16) || found.find(h => h.length === 15) || found[0] || '';
}

function asExpiry(month: string, year: string): string {
  const yy = year.length >= 4 ? year.slice(-2) : year;
  return `${month}/${yy}`;
}

function findExpiry(text: string): string {
  const flat = text.replace(/\n/g, ' ');
  const labeled = flat.match(/(?:valid\s*(?:thru|through|until)?|good\s*thru|expir(?:y|es|ation)?)\s*[:\-]?\s*(0[1-9]|1[0-2])\s*[\/\-]\s*(\d{2,4})\b/i);
  if (labeled) return asExpiry(labeled[1], labeled[2]);

  const re = /\b(0[1-9]|1[0-2])\s*[\/\-]\s*((?:20)\d{2}|\d{2})\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(flat))) {
    const before = flat.slice(Math.max(0, m.index - 4), m.index);
    if (/\d\s*[\/\-]\s*$/.test(before)) continue;
    const after = flat.slice(m.index + m[0].length, m.index + m[0].length + 4);
    if (/^\s*[\/\-]\s*\d/.test(after)) continue;
    return asExpiry(m[1], m[2]);
  }
  return '';
}

function findKind(text: string): string {
  const debit = /\bdebit\b/i.test(text);
  const credit = /\bcredit\b/i.test(text);
  if (debit === credit) return '';
  return debit ? 'debit' : 'credit';
}

function findCvv(text: string): string {
  const m = text.match(/(?:cvv2?|cvc2?|security code)\s*[:\-]?\s*(\d{3,4})\b/i);
  return m ? m[1] : '';
}

function isPersonName(line: string): boolean {
  const t = line.replace(/\s+/g, ' ').trim();
  if (!t || t.length > 80 || /\d/.test(t) || NOISE.test(t)) return false;
  const words = t.split(' ');
  if (words.length < 2 || words.length > 5) return false;
  return words.every(w => NAME_WORD.test(w));
}

function labeledValue(text: string, label: RegExp): string {
  const rows = text.split(/\r?\n/);
  for (let i = 0; i < rows.length; i++) {
    const line = rows[i].trim();
    if (/father/i.test(line)) continue;
    if (!label.test(line)) continue;
    const same = line.replace(label, '').replace(/^[\s:\-–]+/, '').trim();
    if (same) return same.replace(/\s+/g, ' ');
    const next = (rows[i + 1] || '').trim();
    if (next && !/father/i.test(next)) return next.replace(/\s+/g, ' ');
  }
  return '';
}

function findHolder(text: string): string {
  const labeled = labeledValue(text, /^name\b/i);
  if (labeled && !NOISE.test(labeled) && !/\d/.test(labeled)) return clip(labeled, 120);
  const people = linesOf(text).filter(isPersonName);
  return people.length ? clip(people[people.length - 1], 120) : '';
}

function findDob(text: string): string {
  const m = text.match(/(?:date of birth|year of birth|d\.?\s*o\.?\s*b\.?|y\.?\s*o\.?\s*b\.?)\s*[:\-]?\s*(\d{1,2}\s*[\/.\-]\s*\d{1,2}\s*[\/.\-]\s*\d{2,4}|\d{4})/i);
  return m ? m[1].trim() : '';
}

function findGender(text: string): string {
  const m = text.match(/\b(female|male|transgender)\b/i);
  return m ? m[1] : '';
}

function maskLongIds(text: string): string {
  return text
    .replace(/\b\d{4}(?:[ \t-]+\d{4}){3}\b/g, ' ')
    .replace(/\b\d{16}\b/g, ' ');
}

function findAadhaar(text: string): string {
  const flat = maskLongIds(text).replace(/\n/g, ' ');
  const labeled = flat.match(/aadhaar(?:\s+(?:no\.?|number))?\s*[:\-]?\s*((?:\d{4}[\s-]?){2}\d{4}|\d{12})/i);
  if (labeled) {
    const digits = labeled[1].replace(/\D/g, '');
    if (digits.length === 12) return digits;
  }
  const grouped = flat.match(/\b(\d{4})[ \t-]+(\d{4})[ \t-]+(\d{4})\b/);
  if (grouped) return grouped[1] + grouped[2] + grouped[3];
  const tight = flat.match(/\b(\d{12})\b/);
  return tight ? tight[1] : '';
}

function findPan(text: string): string {
  for (const line of linesOf(text)) {
    const compact = line.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const m = compact.match(/[A-Z]{5}[0-9]{4}[A-Z]/);
    if (m) return m[0];
  }
  return '';
}

function findEpic(text: string): string {
  for (const line of linesOf(text)) {
    const compact = line.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const m = compact.match(/[A-Z]{3}\d{7}/);
    if (m) return m[0];
  }
  return '';
}

function findAddress(text: string): string {
  const rows = text.split(/\r?\n/).map(l => l.trim());
  const idx = rows.findIndex(l => /^address\b/i.test(l));
  if (idx < 0) return '';
  const parts: string[] = [];
  const same = rows[idx].replace(/^address\s*[:\-]?\s*/i, '').trim();
  if (same) parts.push(same);
  for (let i = idx + 1; i < rows.length && parts.length < 6; i++) {
    const line = rows[i];
    if (!line) {
      if (parts.length) break;
      continue;
    }
    if (/^(uidai|government|govt|help|www\.|https?:|vid\b|aadhaar|male|female|transgender|dob\b|date of birth|year of birth|epic\b)/i.test(line)) break;
    if (/^\d{4}(?:\s+\d{4}){1,3}$/.test(line)) break;
    parts.push(line);
  }
  return clip(parts.join(', '), VALUE_MAX);
}

function put(values: Record<string, string>, key: string, value: string) {
  const next = value.trim();
  if (next) values[key] = next;
}

function readCustom(text: string): CardField[] {
  const out: CardField[] = [];
  for (const line of linesOf(text)) {
    if (out.length >= CUSTOM_MAX) break;
    if (!/[A-Za-z0-9]/.test(line) || line.length < 2) continue;
    const labeled = line.match(/^(.{1,40}?)\s*[:\-]\s*(.+)$/);
    const label = labeled ? clip(labeled[1], LABEL_MAX) : `Line ${out.length + 1}`;
    const value = clip(labeled ? labeled[2] : line, VALUE_MAX);
    if (!label || !value) continue;
    out.push({ key: `f${out.length + 1}`, label, value, secret: false });
  }
  return out;
}

function nicknameFor(type: CardType, values: Record<string, string>): string {
  if (type === 'payment') return clip(values.bank || values.holder || '', NICKNAME_MAX);
  if (type === 'aadhaar' || type === 'pan' || type === 'voter') return clip(values.name || '', NICKNAME_MAX);
  return '';
}

export function scanHasDetails(scan: CardScan): boolean {
  return scan.custom.length > 0 || Object.keys(scan.values).length > 0;
}

/** The first side keeps a field it already filled. The other side fills what is still empty. */
export function mergeCardScans(first: CardScan, second: CardScan): CardScan {
  const values = { ...first.values };
  for (const [key, value] of Object.entries(second.values)) {
    if (!values[key] && value.trim()) values[key] = value.trim();
  }
  const custom = first.custom.map(row => ({ ...row }));
  for (const row of second.custom) {
    if (custom.length >= CUSTOM_MAX) break;
    custom.push({ key: `f${custom.length + 1}`, label: row.label, value: row.value, secret: false });
  }
  return { values, nickname: first.nickname || second.nickname, custom };
}

export function readCardText(type: CardType, raw: string): CardScan {
  const text = typeof raw === 'string' ? raw : '';
  if (!text.trim()) return EMPTY;

  if (type === 'custom') return { values: {}, nickname: '', custom: readCustom(text) };

  const values: Record<string, string> = {};
  if (type === 'payment') {
    put(values, 'number', findCardNumber(text));
    put(values, 'expiry', findExpiry(text));
    put(values, 'holder', findHolder(text));
    put(values, 'cvv', findCvv(text));
    put(values, 'kind', findKind(text));
    const bank = knownBank(text);
    if (bank) values.bank = bank;
  } else if (type === 'aadhaar') {
    put(values, 'number', findAadhaar(text));
    put(values, 'name', clip(findHolder(text), 120));
    put(values, 'dob', findDob(text));
    put(values, 'gender', findGender(text));
    put(values, 'address', findAddress(text));
  } else if (type === 'pan') {
    put(values, 'number', findPan(text));
    put(values, 'name', clip(findHolder(text), 120));
    put(values, 'dob', findDob(text));
  } else if (type === 'voter') {
    put(values, 'epic', findEpic(text));
    put(values, 'name', clip(findHolder(text), 120));
    put(values, 'dob', findDob(text));
    put(values, 'address', findAddress(text));
  }

  return { values, nickname: nicknameFor(type, values), custom: [] };
}
