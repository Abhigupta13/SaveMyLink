/** Max body chars stored server-side for a saved SMS. */
export const SAVED_SMS_BODY_MAX = 8_000;

export type SmsSourceInput = {
  address?: string;
  body?: string;
  date: number;
};

export function smsSourceRaw(input: SmsSourceInput): string {
  const address = (input.address || '').trim().toLowerCase();
  const body = (input.body || '').trim();
  const dateBucket = Math.floor(Number(input.date) || 0);
  return `${address}\n${dateBucket}\n${body}`;
}

export function trimSmsBody(body: string): string {
  const t = body.trim();
  if (t.length <= SAVED_SMS_BODY_MAX) return t;
  return `${t.slice(0, SAVED_SMS_BODY_MAX)}…`;
}

export async function smsSourceKey(input: SmsSourceInput): Promise<string> {
  const raw = smsSourceRaw(input);
  const hex = await digestSha256Hex(raw);
  return hex.slice(0, 40);
}

/** Browser and Node — imported from client pages and server actions. */
export async function digestSha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const buf = await globalThis.crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const { createHash } = await import('crypto');
  return createHash('sha256').update(text, 'utf8').digest('hex');
}