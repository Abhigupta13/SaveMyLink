/**
 * How a saved card is drawn. The number on the picture is the last 4 until the eye is open.
 * The CVV on that picture stays masked until the same eye is open.
 * The stored value is unchanged — copying still uses the field, not this text.
 */

export type PayNetwork = 'visa' | 'mastercard' | 'amex' | 'rupay' | 'diners' | 'unknown';

export interface BankLook {
  key: string;
  label: string;
  detail: string;
  from: string;
  via: string;
  to: string;
  glow: string;
}

const PRESETS: { key: string; any: RegExp[]; label: string; from: string; via: string; to: string; glow: string }[] = [
  { key: 'hdfc', any: [/hdfc/], label: 'HDFC Bank', from: '#6b1630', via: '#3a0d18', to: '#14060a', glow: 'rgba(244, 63, 94, 0.55)' },
  { key: 'sbi', any: [/\bstate bank\b/, /\bsbi\b/], label: 'State Bank of India', from: '#1a56b0', via: '#0d3270', to: '#071428', glow: 'rgba(147, 197, 253, 0.5)' },
  { key: 'icici', any: [/icici/], label: 'ICICI Bank', from: '#ea580c', via: '#9a3412', to: '#1c0c08', glow: 'rgba(253, 186, 116, 0.55)' },
  { key: 'axis', any: [/\baxis\b/], label: 'Axis Bank', from: '#be123c', via: '#4c0519', to: '#16060c', glow: 'rgba(251, 113, 133, 0.5)' },
  { key: 'kotak', any: [/kotak/], label: 'Kotak', from: '#dc2626', via: '#7f1d1d', to: '#1a0808', glow: 'rgba(252, 165, 165, 0.45)' },
  { key: 'yes', any: [/yes bank/, /\byes\b/], label: 'YES Bank', from: '#2563eb', via: '#1e3a8a', to: '#0b1224', glow: 'rgba(191, 219, 254, 0.45)' },
  { key: 'indusind', any: [/indusind/, /indus ind/], label: 'IndusInd Bank', from: '#9f1239', via: '#4c0519', to: '#14060c', glow: 'rgba(253, 164, 175, 0.4)' },
  { key: 'idfc', any: [/idfc/], label: 'IDFC FIRST', from: '#e11d48', via: '#881337', to: '#1a080c', glow: 'rgba(253, 164, 175, 0.45)' },
  { key: 'pnb', any: [/\bpnb\b/, /punjab national/], label: 'Punjab National Bank', from: '#d97706', via: '#92400e', to: '#1c1408', glow: 'rgba(253, 224, 71, 0.4)' },
  { key: 'baroda', any: [/baroda/], label: 'Bank of Baroda', from: '#f97316', via: '#c2410c', to: '#1c1008', glow: 'rgba(254, 215, 170, 0.5)' },
  { key: 'canara', any: [/canara/], label: 'Canara Bank', from: '#eab308', via: '#a16207', to: '#1c1606', glow: 'rgba(254, 240, 138, 0.4)' },
  { key: 'union', any: [/union bank/], label: 'Union Bank', from: '#1d4ed8', via: '#1e3a8a', to: '#0b1428', glow: 'rgba(191, 219, 254, 0.4)' },
  { key: 'citi', any: [/citi/], label: 'Citibank', from: '#0284c7', via: '#075985', to: '#082032', glow: 'rgba(186, 230, 253, 0.45)' },
  { key: 'hsbc', any: [/hsbc/], label: 'HSBC', from: '#be123c', via: '#4c0519', to: '#14060a', glow: 'rgba(254, 205, 211, 0.4)' },
  { key: 'amex', any: [/american express/, /\bamex\b/], label: 'American Express', from: '#0f766e', via: '#115e59', to: '#04201c', glow: 'rgba(153, 246, 228, 0.4)' },
  { key: 'sc', any: [/standard chartered/, /\bscb\b/], label: 'Standard Chartered', from: '#0e7490', via: '#155e75', to: '#042028', glow: 'rgba(165, 243, 252, 0.4)' },
  { key: 'rbl', any: [/\brbl\b/], label: 'RBL Bank', from: '#1e40af', via: '#172554', to: '#0b1020', glow: 'rgba(191, 219, 254, 0.35)' },
  { key: 'au', any: [/\bau bank\b/, /\bau small\b/, /\bau sfb\b/, /(^|\s)au($|\s)/], label: 'AU Bank', from: '#ea580c', via: '#9a3412', to: '#1c0c06', glow: 'rgba(254, 215, 170, 0.5)' },
  { key: 'federal', any: [/\bfederal\b/], label: 'Federal Bank', from: '#1d4ed8', via: '#1e40af', to: '#0b1428', glow: 'rgba(191, 219, 254, 0.4)' },
  { key: 'idbi', any: [/\bidbi\b/], label: 'IDBI Bank', from: '#0f766e', via: '#115e59', to: '#04201c', glow: 'rgba(153, 246, 228, 0.35)' },
  { key: 'indian', any: [/indian bank/], label: 'Indian Bank', from: '#1d4ed8', via: '#1e3a8a', to: '#0b1428', glow: 'rgba(191, 219, 254, 0.4)' },
];

/** Names offered in the bank menu, in the same order as the colour presets. */
export const BANK_NAMES = PRESETS.map(p => p.label);

/** A bank from the colour list, when the text names one. Never the raw line. */
export function knownBank(text: string): string | null {
  const hay = text.toLowerCase();
  if (!hay.trim()) return null;
  const hit = PRESETS.find(p => p.any.some(r => r.test(hay)));
  return hit ? hit.label : null;
}

const PLAIN: Omit<BankLook, 'label' | 'detail'> = {
  key: 'plain',
  from: '#3a3a44',
  via: '#1c1c24',
  to: '#0e0e12',
  glow: 'rgba(196, 181, 253, 0.42)',
};

export function payKindLabel(value: string): string {
  if (value === 'credit') return 'Credit';
  if (value === 'debit') return 'Debit';
  return '';
}

export function fieldValue(fields: { key: string; value: string }[], key: string): string {
  return fields.find(f => f.key === key)?.value?.trim() || '';
}

export function payNetwork(raw: string): PayNetwork {
  const d = raw.replace(/\D/g, '');
  if (!d) return 'unknown';
  if (/^3[47]/.test(d)) return 'amex';
  if (/^3(?:0[0-5]|[68])/.test(d)) return 'diners';
  if (/^(5[1-5]|2(?:2[2-9]|[3-6]\d|7[01]|720))/.test(d)) return 'mastercard';
  if (/^4/.test(d)) return 'visa';
  if (/^(508|353|356|6521|6522|60|65|81|82)/.test(d)) return 'rupay';
  return 'unknown';
}

export const NETWORK_LABEL: Record<PayNetwork, string> = {
  visa: 'VISA',
  mastercard: 'Mastercard',
  amex: 'AMEX',
  rupay: 'RuPay',
  diners: 'Diners',
  unknown: '',
};

export function bankLook(bank: string, nickname: string, network: PayNetwork = 'unknown'): BankLook {
  const rawBank = bank.trim();
  const nick = nickname.trim();
  const hay = `${rawBank} ${nick}`.toLowerCase();
  const hit = PRESETS.find(p => p.any.some(r => r.test(hay)));
  const chosen = hit || (network === 'amex' ? PRESETS.find(p => p.key === 'amex') : undefined);
  if (!chosen) {
    return { ...PLAIN, label: rawBank || nick || 'Card', detail: '' };
  }
  const same = rawBank.toLowerCase() === chosen.label.toLowerCase();
  const covered = chosen.label.toLowerCase().includes(rawBank.toLowerCase());
  // A short alias ("SBI") is already the bank. A longer line ("HDFC Millennia") stays as the product.
  const detail = rawBank && !same && !covered && rawBank.length > chosen.label.length ? rawBank : '';
  return {
    key: chosen.key,
    label: chosen.label,
    detail,
    from: chosen.from,
    via: chosen.via,
    to: chosen.to,
    glow: chosen.glow,
  };
}

function groupsOf(digits: string, network: PayNetwork): string[] {
  if (!digits) return [];
  if (network === 'amex' && digits.length > 10) {
    return [digits.slice(0, 4), digits.slice(4, 10), digits.slice(10, 15)].filter(Boolean);
  }
  return digits.match(/.{1,4}/g) || [digits];
}

/** Spaced groups. Hidden groups are bullets; the last group stays readable. */
export function faceDigits(raw: string, revealed: boolean, network: PayNetwork = 'unknown', emptyGroups = 4): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return revealed ? '' : Array.from({ length: emptyGroups }, () => '••••').join('   ');
  const groups = groupsOf(digits, network);
  const shown = revealed
    ? groups
    : groups.map((g, i) => (i === groups.length - 1 ? g : '•'.repeat(g.length)));
  return shown.join('   ');
}

export function facePan(raw: string, revealed: boolean): string {
  const pan = raw.replace(/\s+/g, '').toUpperCase();
  if (!pan) return revealed ? '' : '••••• ••••';
  if (revealed || pan.length <= 4) return pan;
  return `${'•'.repeat(Math.min(pan.length - 4, 6))} ${pan.slice(-4)}`;
}

export function dobCaption(value: string): string {
  return /^\d{4}$/.test(value.trim()) ? 'Year of birth' : 'DOB';
}
