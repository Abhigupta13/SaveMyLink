import type { ParsedTimeline } from './parse';

export type TimelineSpan = { minMs: number; maxMs: number };

export function yearsInTimeline(parsed: ParsedTimeline): number[] {
  const set = new Set<number>();
  for (const seg of parsed.segments) {
    set.add(new Date(seg.startMs).getUTCFullYear());
    set.add(new Date(seg.endMs).getUTCFullYear());
  }
  return [...set].sort((a, b) => b - a);
}

export function spanInTimeline(parsed: ParsedTimeline): TimelineSpan {
  let minMs = Infinity;
  let maxMs = -Infinity;
  for (const seg of parsed.segments) {
    minMs = Math.min(minMs, seg.startMs, seg.endMs);
    maxMs = Math.max(maxMs, seg.startMs, seg.endMs);
  }
  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs)) {
    const now = Date.now();
    return { minMs: now, maxMs: now };
  }
  return { minMs, maxMs };
}

export function msToDateInput(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dateInputToStartMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}

export function dateInputToEndMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
}

export function clampRange(
  fromMs: number,
  toMs: number,
  fileMinMs: number,
  fileMaxMs: number,
): { fromMs: number; toMs: number } {
  let from = Math.max(fileMinMs, fromMs);
  let to = Math.min(fileMaxMs, toMs);
  if (from > to) {
    const swap = from;
    from = to;
    to = swap;
  }
  return { fromMs: from, toMs: to };
}

export function isFullSpan(
  fromMs: number,
  toMs: number,
  fileMinMs: number,
  fileMaxMs: number,
): boolean {
  if (!fileMinMs || !fileMaxMs) return true;
  return msToDateInput(fromMs) === msToDateInput(fileMinMs) && msToDateInput(toMs) === msToDateInput(fileMaxMs);
}

export function formatRangeLabel(fromMs: number, toMs: number): string {
  const a = new Date(fromMs);
  const b = new Date(toMs);
  const sameYear = a.getFullYear() === b.getFullYear();
  const left = a.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: sameYear ? undefined : 'numeric',
  });
  const right = b.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return `${left} – ${right}`;
}
