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

function compactDlNumber(raw: string): string {
  let built = '';
  for (const part of raw.trim().split(/\s+/)) {
    const chunk = part.replace(/-/g, '').toUpperCase();
    if (!/^[A-Z0-9]+$/.test(chunk)) break;
    if (/^[A-Z]{3,}$/.test(chunk) && built.length >= 8) break;
    built += chunk;
    if (built.length > 20) return '';
  }
  return built.length >= 8 && built.length <= 20 ? built : '';
}

function findDlNumber(text: string): string {
  const flat = text.replace(/\n/g, ' ');
  const labeled = flat.match(
    /(?:d\.?\s*l\.?\s*(?:no\.?)?|driving\s*licen[cs]e|licen[cs]e(?:\s+no\.?)?)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\s-]{6,22})/i,
  );
  if (labeled) {
    const stored = compactDlNumber(labeled[1]);
    if (stored) return stored;
  }
  for (const line of linesOf(text)) {
    const labeledLine = line.match(
      /(?:d\.?\s*l\.?\s*(?:no\.?)?|driving\s*licen[cs]e|licen[cs]e(?:\s+no\.?)?)\s*[:\-]?\s*(.+)/i,
    );
    if (labeledLine) {
      const stored = compactDlNumber(labeledLine[1]);
      if (stored) return stored;
    }
    const compact = line.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (/^[A-Z0-9]{8,20}$/.test(compact) && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(compact)) return compact;
  }
  return '';
}

function findPassportNumber(text: string): string {
  const flat = text.replace(/\n/g, ' ');
  const labeled = flat.match(/passport(?:\s+no\.?)?\s*[:\-]?\s*([A-Z][A-Z0-9]{5,8})/i);
  if (labeled) {
    const compact = labeled[1].replace(/\s+/g, '').toUpperCase();
    if (/^[A-Z0-9]{6,9}$/.test(compact)) return compact;
  }
  for (const line of linesOf(text)) {
    const compact = line.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const indian = compact.match(/[A-Z]\d{7}/);
    if (indian) return indian[0];
    if (/^[A-Z0-9]{6,9}$/.test(compact)) return compact;
  }
  return '';
}

function findValidTill(text: string): string {
  const m = text.match(
    /(?:valid\s*(?:till|upto|up\s*to|thru|through)|validity)\s*[:\-]?\s*(\d{1,2}\s*[\/.\-]\s*\d{1,2}\s*[\/.\-]\s*\d{2,4}|\d{4})/i,
  );
  return m ? m[1].trim() : '';
}

function findIssueDate(text: string): string {
  const m = text.match(
    /(?:date of issue|issue\s*date|issued on|d\.?\s*o\.?\s*i\.?)\s*[:\-]?\s*(\d{1,2}\s*[\/.\-]\s*\d{1,2}\s*[\/.\-]\s*\d{2,4}|\d{4})/i,
  );
  return m ? m[1].trim() : '';
}

function findBloodGroup(text: string): string {
  const labeled = labeledValue(text, /^blood\s*group\b/i);
  if (labeled) return clip(labeled.replace(/\s+/g, ''), 8).toUpperCase();
  const m = text.match(/\bblood\s*group\s*[:\-]?\s*((?:AB|A|B|O)\s*[+-])/i);
  if (m) return m[1].replace(/\s+/g, '').toUpperCase();
  const loose = text.match(/\b(AB[+-]|A[+-]|B[+-]|O[+-])\b/);
  return loose ? loose[1].toUpperCase() : '';
}

function findDlRelation(text: string): string {
  const labeled = labeledValue(text, /^(?:son|daughter|wife)\s+of\b/i);
  if (labeled) return clip(labeled, 120);
  for (const line of linesOf(text)) {
    const short = line.match(/^(s\/o|d\/o|w\/o)\s*[:\-]?\s*(.+)$/i);
    if (short) return clip(`${short[1].toUpperCase()} ${short[2].trim()}`, 120);
    const long = line.match(/^(son|daughter|wife)\s+of\s*[:\-]?\s*(.+)$/i);
    if (long) return clip(line, 120);
  }
  return '';
}

function findPlaceOfIssue(text: string): string {
  const labeled = labeledValue(text, /^place\s+of\s+issue\b/i);
  if (labeled) return clip(labeled, 120);
  const m = text.match(/(?:issued?\s+at|issue\s+place)\s*[:\-]?\s*(.+)$/im);
  return m ? clip(m[1], 120) : '';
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
    if (/^(uidai|government|govt|help|www\.|https?:|vid\b|aadhaar|male|female|transgender|dob\b|date of birth|year of birth|epic\b|blood\s*group|valid|issue\s*date|date of issue|licen[cs]e|dl\b)/i.test(line)) break;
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
  if (type === 'aadhaar' || type === 'pan' || type === 'voter' || type === 'dl' || type === 'passport') {
    return clip(values.name || '', NICKNAME_MAX);
  }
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
  } else if (type === 'dl') {
    put(values, 'number', findDlNumber(text));
    put(values, 'name', clip(findHolder(text), 120));
    put(values, 'relation', findDlRelation(text));
    put(values, 'dob', findDob(text));
    put(values, 'bloodGroup', findBloodGroup(text));
    put(values, 'issueDate', findIssueDate(text));
    put(values, 'validTill', findValidTill(text));
    put(values, 'address', findAddress(text));
  } else if (type === 'passport') {
    put(values, 'number', findPassportNumber(text));
    put(values, 'name', clip(findHolder(text), 120));
    put(values, 'dob', findDob(text));
    put(values, 'expiry', labeledValue(text, /^date\s+of\s+expir\w*/i) || findValidTill(text));
    put(values, 'placeOfIssue', findPlaceOfIssue(text));
  }

  return { values, nickname: nicknameFor(type, values), custom: [] };
}
