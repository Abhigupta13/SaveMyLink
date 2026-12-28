import { parseCoordString } from './coords';

export type RawSegment = {
  startMs: number;
  endMs: number;
  visit?: {
    semanticType?: string;
    lat: number;
    lng: number;
  };
  activity?: {
    mode: string;
    start: { lat: number; lng: number };
    end: { lat: number; lng: number };
    distanceM: number;
    path: { lat: number; lng: number; ms: number }[];
  };
  pathOnly?: { lat: number; lng: number; ms: number }[];
};

export type ParsedTimeline = {
  segments: RawSegment[];
  format: 'android' | 'ios' | 'legacy';
};

function msFromIso(iso: unknown): number | null {
  if (typeof iso !== 'string') return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

function looksLikeSegment(o: unknown): boolean {
  if (!o || typeof o !== 'object') return false;
  const seg = o as Record<string, unknown>;
  if (typeof seg.startTime !== 'string') return false;
  return !!(seg.visit || seg.activity || seg.timelinePath);
}

export function detectTimelineSegments(data: unknown): { segments: unknown[]; format: ParsedTimeline['format'] } {
  if (Array.isArray(data)) {
    if (data.length > 0 && looksLikeSegment(data[0])) {
      return { segments: data, format: 'ios' };
    }
    throw new Error('Not a Google Timeline export. Choose Timeline.json or location-history.json.');
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Not a Google Timeline export. Choose Timeline.json or location-history.json.');
  }
  const root = data as Record<string, unknown>;
  if (Array.isArray(root.semanticSegments)) {
    return { segments: root.semanticSegments as unknown[], format: 'android' };
  }
  if (Array.isArray(root.timelineObjects)) {
    return { segments: root.timelineObjects as unknown[], format: 'legacy' };
  }
  throw new Error('Not a Google Timeline export. Choose Timeline.json or location-history.json.');
}

function parseActivityPath(
  seg: Record<string, unknown>,
  startMs: number,
  endMs: number,
  format: 'android' | 'ios' | 'legacy',
): { lat: number; lng: number; ms: number }[] {
  const path = seg.timelinePath;
  if (!Array.isArray(path) || path.length === 0) return [];
  const out: { lat: number; lng: number; ms: number }[] = [];
  for (const pt of path) {
    if (!pt || typeof pt !== 'object') continue;
    const row = pt as Record<string, unknown>;
    let ms: number | null = null;
    if (format === 'ios' && row.durationMinutesOffsetFromStartTime != null) {
      const off = Number(row.durationMinutesOffsetFromStartTime);
      if (Number.isFinite(off)) ms = startMs + off * 60_000;
    } else if (typeof row.time === 'string') {
      ms = msFromIso(row.time);
    }
    const coord = parseCoordString(row.point ?? row);
    if (coord && ms != null) out.push({ ...coord, ms });
  }
  if (out.length === 0) return [];
  out.sort((a, b) => a.ms - b.ms);
  return out;
}

function modeFromCandidate(type: unknown): string {
  if (typeof type !== 'string') return 'unknown';
  return type.toLowerCase();
}

export function parseTimelineJson(text: string): ParsedTimeline {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Could not read this file. Export Timeline data as JSON from Google Maps.');
  }

  const { segments: rawSegs, format } = detectTimelineSegments(data);
  const segments: RawSegment[] = [];

  for (const raw of rawSegs) {
    if (!raw || typeof raw !== 'object') continue;
    const seg = raw as Record<string, unknown>;
    const startMs = msFromIso(seg.startTime);
    const endMs = msFromIso(seg.endTime);
    if (startMs == null || endMs == null) continue;

    if (seg.visit && typeof seg.visit === 'object') {
      const v = seg.visit as Record<string, unknown>;
      const tc = v.topCandidate as Record<string, unknown> | undefined;
      const loc = parseCoordString(tc?.placeLocation ?? v.placeLocation);
      if (!loc) continue;
      const semantic =
        (typeof tc?.semanticType === 'string' && tc.semanticType) ||
        (typeof v.semanticType === 'string' && v.semanticType) ||
        '';
      segments.push({
        startMs,
        endMs,
        visit: {
          semanticType: semantic,
          lat: loc.lat,
          lng: loc.lng,
        },
      });
      continue;
    }

    if (seg.activity && typeof seg.activity === 'object') {
      const a = seg.activity as Record<string, unknown>;
      const tc = a.topCandidate as Record<string, unknown> | undefined;
      const start = parseCoordString(a.start);
      const end = parseCoordString(a.end);
      if (!start || !end) continue;
      const dist = Number(a.distanceMeters ?? a.distanceM ?? 0);
      const path = parseActivityPath(seg, startMs, endMs, format);
      segments.push({
        startMs,
        endMs,
        activity: {
          mode: modeFromCandidate(tc?.type ?? a.activityType),
          start,
          end,
          distanceM: Number.isFinite(dist) ? dist : 0,
          path,
        },
      });
      continue;
    }

    if (Array.isArray(seg.timelinePath) && seg.timelinePath.length > 0) {
      const path = parseActivityPath(seg, startMs, endMs, format);
      if (path.length > 0) {
        segments.push({
          startMs,
          endMs,
          pathOnly: path,
        });
      }
    }
  }

  segments.sort((a, b) => a.startMs - b.startMs);
  if (segments.length === 0) {
    throw new Error('No trips found in this file. Turn on Timeline in Google Maps and try again.');
  }

  return { segments, format };
}