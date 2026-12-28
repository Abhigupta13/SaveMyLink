import { haversineM } from './coords';
import type { ParsedTimeline, RawSegment } from './parse';
import {
  JOURNEY_LEG_COLORS,
  type CleanedJourney,
  type JourneyLeg,
  type JourneyMapLabel,
  type JourneyStop,
  type JourneyTrip,
} from './types';
import { nearestCityLabel, nearestNamedCity, pickMapLabels } from './cities';

const HOME_TYPES = new Set(['home', 'work', 'HOME', 'WORK']);
const PATH_PAD_MS = 5 * 60_000;
const TRIP_GAP_MS = 45 * 60_000;
const MIN_LABEL_TRIP_KM = 25;

function isHomeWork(semantic?: string): boolean {
  if (!semantic) return false;
  return HOME_TYPES.has(semantic) || semantic.toLowerCase() === 'home' || semantic.toLowerCase() === 'work';
}

export type CleanOptions = {
  fromMs: number;
  toMs: number;
  hideHomeWork: boolean;
  title?: string;
  year?: number;
};

function inRange(ms: number, from: number, to: number) {
  return ms >= from && ms <= to;
}

function filterSegment(seg: RawSegment, from: number, to: number): boolean {
  return seg.endMs >= from && seg.startMs <= to;
}

function timeOverlap(a0: number, a1: number, b0: number, b1: number, pad = PATH_PAD_MS): boolean {
  return b0 - pad < a1 && b1 + pad > a0;
}

function tripColor(i: number): string {
  return JOURNEY_LEG_COLORS[i % JOURNEY_LEG_COLORS.length];
}

type TimedPoint = { lat: number; lng: number; ms: number };

function simplifyCoords(coords: [number, number][], minStepM = 100, maxPoints = 280): [number, number][] {
  if (coords.length <= 2) return coords;
  const thinned: [number, number][] = [coords[0]];
  let last = coords[0];
  for (let i = 1; i < coords.length - 1; i++) {
    const c = coords[i];
    if (haversineM({ lng: last[0], lat: last[1] }, { lng: c[0], lat: c[1] }) >= minStepM) {
      thinned.push(c);
      last = c;
    }
  }
  const end = coords[coords.length - 1];
  if (thinned[thinned.length - 1] !== end) thinned.push(end);

  if (thinned.length <= maxPoints) return thinned;
  const out: [number, number][] = [];
  const step = (thinned.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    out.push(thinned[Math.min(thinned.length - 1, Math.round(i * step))]);
  }
  return out;
}

function scrubPoint(
  lat: number,
  lng: number,
  hideSpots: { lat: number; lng: number }[],
  radiusM: number,
): boolean {
  for (const s of hideSpots) {
    const shifted = { lat: s.lat + 0.0036, lng: s.lng + 0.0036 };
    if (haversineM({ lat, lng }, shifted) < radiusM) return true;
  }
  return false;
}

function mergeTimedPoints(
  base: TimedPoint[],
  extra: TimedPoint[],
  fromMs: number,
  toMs: number,
  hideSpots: { lat: number; lng: number }[],
  hideHomeWork: boolean,
): TimedPoint[] {
  const all = [...base, ...extra]
    .filter(p => inRange(p.ms, fromMs, toMs))
    .filter(p => !hideHomeWork || !scrubPoint(p.lat, p.lng, hideSpots, 500));
  all.sort((a, b) => a.ms - b.ms);
  const out: TimedPoint[] = [];
  for (const p of all) {
    const last = out[out.length - 1];
    if (last && haversineM(last, p) < 30 && Math.abs(last.ms - p.ms) < 60_000) continue;
    out.push(p);
  }
  return out;
}

function timedToCoords(pts: TimedPoint[]): [number, number][] {
  return pts.map(p => [p.lng, p.lat] as [number, number]);
}

function bestActivityForPath(
  pathSeg: RawSegment,
  activities: RawSegment[],
): number | null {
  let best: number | null = null;
  let bestOverlap = 0;
  for (let i = 0; i < activities.length; i++) {
    const a = activities[i];
    if (!a.activity) continue;
    const start = Math.max(pathSeg.startMs, a.startMs);
    const end = Math.min(pathSeg.endMs, a.endMs);
    if (end > start) {
      const o = end - start;
      if (o > bestOverlap) {
        bestOverlap = o;
        best = i;
      }
    }
  }
  return bestOverlap > 0 ? best : null;
}

function buildRawLeg(
  seg: RawSegment,
  extraPath: TimedPoint[],
  opts: CleanOptions,
  hideSpots: { lat: number; lng: number }[],
  legIndex: number,
): JourneyLeg | null {
  const fromMs = opts.fromMs;
  const toMs = opts.toMs;
  const startMs = Math.max(seg.startMs, fromMs);
  const endMs = Math.min(seg.endMs, toMs);

  let distanceM = 0;
  let mode = 'travel';
  let coords: [number, number][] = [];

  if (seg.activity) {
    mode = seg.activity.mode;
    distanceM = seg.activity.distanceM;
    const basePts = seg.activity.path.map(p => ({ lat: p.lat, lng: p.lng, ms: p.ms }));
    const merged = mergeTimedPoints(basePts, extraPath, fromMs, toMs, hideSpots, opts.hideHomeWork);
    coords = timedToCoords(merged);
    if (coords.length < 2) {
      if (
        !opts.hideHomeWork ||
        (!scrubPoint(seg.activity.start.lat, seg.activity.start.lng, hideSpots, 500) &&
          !scrubPoint(seg.activity.end.lat, seg.activity.end.lng, hideSpots, 500))
      ) {
        coords = [
          [seg.activity.start.lng, seg.activity.start.lat],
          [seg.activity.end.lng, seg.activity.end.lat],
        ];
      }
    }
  } else if (seg.pathOnly) {
    const merged = mergeTimedPoints(
      [],
      seg.pathOnly.map(p => ({ lat: p.lat, lng: p.lng, ms: p.ms })),
      fromMs,
      toMs,
      hideSpots,
      opts.hideHomeWork,
    );
    coords = timedToCoords(merged);
    if (coords.length >= 2) {
      for (let i = 1; i < coords.length; i++) {
        distanceM += haversineM(
          { lng: coords[i - 1][0], lat: coords[i - 1][1] },
          { lng: coords[i][0], lat: coords[i][1] },
        );
      }
    }
  }

  if (coords.length < 2) return null;

  const line = simplifyCoords(coords);
  const id = `leg-${legIndex}`;

  return {
    id,
    mode,
    coords: line,
    color: tripColor(legIndex),
    distanceM:
      distanceM > 0
        ? distanceM
        : haversineM(
            { lng: coords[0][0], lat: coords[0][1] },
            { lng: coords[coords.length - 1][0], lat: coords[coords.length - 1][1] },
          ),
    startMs,
    endMs,
    tripId: '',
  };
}

function groupLegsIntoTrips(legs: JourneyLeg[]): JourneyTrip[] {
  const sorted = [...legs].sort((a, b) => a.startMs - b.startMs);
  const trips: JourneyTrip[] = [];
  let bucket: JourneyLeg[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    const color = tripColor(trips.length);
    const distanceM = bucket.reduce((n, l) => n + l.distanceM, 0);
    const startMs = bucket[0].startMs;
    const endMs = bucket[bucket.length - 1].endMs;
    const last = bucket[bucket.length - 1];
    const end = last.coords[last.coords.length - 1];
    const id = `trip-${trips.length}`;
    for (const leg of bucket) {
      leg.tripId = id;
      leg.color = color;
    }
    trips.push({
      id,
      legs: bucket,
      color,
      distanceM,
      startMs,
      endMs,
      endLat: end[1],
      endLng: end[0],
      endLabel: nearestNamedCity(end[1], end[0]) ?? nearestCityLabel(end[1], end[0]),
    });
    bucket = [];
  };

  for (const leg of sorted) {
    if (bucket.length > 0 && leg.startMs - bucket[bucket.length - 1].endMs > TRIP_GAP_MS) {
      flush();
    }
    bucket.push(leg);
  }
  flush();
  return trips;
}

export function buildJourney(parsed: ParsedTimeline, opts: CleanOptions): CleanedJourney {
  const fromMs = opts.fromMs;
  const toMs = opts.toMs;
  const year = opts.year ?? new Date(fromMs).getUTCFullYear();
  const hideSpots: { lat: number; lng: number }[] = [];

  for (const seg of parsed.segments) {
    if (seg.visit && isHomeWork(seg.visit.semanticType)) {
      hideSpots.push({ lat: seg.visit.lat, lng: seg.visit.lng });
    }
  }

  const inRangeSegments = parsed.segments.filter(seg => filterSegment(seg, fromMs, toMs));
  const activities = inRangeSegments.filter(s => s.activity);
  const pathOnlySegs = inRangeSegments.filter(s => s.pathOnly);
  const pathExtraByActivity = new Map<number, TimedPoint[]>();
  const orphanPathOnly: RawSegment[] = [];

  for (const po of pathOnlySegs) {
    const idx = bestActivityForPath(po, activities);
    if (idx != null) {
      const pts = po.pathOnly!.map(p => ({ lat: p.lat, lng: p.lng, ms: p.ms }));
      const prev = pathExtraByActivity.get(idx) ?? [];
      pathExtraByActivity.set(idx, prev.concat(pts));
    } else {
      orphanPathOnly.push(po);
    }
  }

  const stops: JourneyStop[] = [];
  const legs: JourneyLeg[] = [];
  let legIndex = 0;

  for (const seg of inRangeSegments) {
    if (seg.visit) {
      const { lat, lng } = seg.visit;
      if (opts.hideHomeWork && isHomeWork(seg.visit.semanticType)) continue;
      if (opts.hideHomeWork && scrubPoint(lat, lng, hideSpots, 800)) continue;
      stops.push({
        ms: Math.max(seg.startMs, fromMs),
        lat,
        lng,
        label: nearestCityLabel(lat, lng),
      });
      continue;
    }
    if (seg.activity) {
      const actIdx = activities.indexOf(seg);
      const extra = actIdx >= 0 ? pathExtraByActivity.get(actIdx) ?? [] : [];
      const leg = buildRawLeg(seg, extra, opts, hideSpots, legIndex);
      if (leg) {
        legs.push(leg);
        legIndex += 1;
      }
    }
  }

  for (const po of orphanPathOnly) {
    const overlapsActivity = activities.some(a =>
      timeOverlap(po.startMs, po.endMs, a.startMs, a.endMs),
    );
    if (overlapsActivity) continue;
    const leg = buildRawLeg(po, [], opts, hideSpots, legIndex);
    if (leg) {
      legs.push(leg);
      legIndex += 1;
    }
  }

  if (legs.length === 0 && stops.length === 0) {
    throw new Error('No trips in this date range. Pick different dates or export a fuller Timeline.');
  }

  const trips = groupLegsIntoTrips(legs);

  const labelCandidates: JourneyMapLabel[] = trips
    .filter(t => t.distanceM / 1000 >= MIN_LABEL_TRIP_KM)
    .map(t => ({
      lat: t.endLat,
      lng: t.endLng,
      label: t.endLabel,
      ms: t.endMs,
    }));
  const mapLabels = pickMapLabels(labelCandidates, 22);

  const points: CleanedJourney['points'] = [];
  const timeOrdered = [...legs].sort((a, b) => a.startMs - b.startMs);
  let tripKmAcc = 0;

  for (const leg of timeOrdered) {
    const legKm = leg.distanceM / 1000;
    const span = Math.max(1, leg.endMs - leg.startMs);
    const n = leg.coords.length;
    const step = Math.max(1, Math.ceil(n / 80));
    for (let i = 0; i < n; i += step) {
      const [lng, lat] = leg.coords[i];
      const frac = n > 1 ? i / (n - 1) : 1;
      points.push({
        lng,
        lat,
        km: tripKmAcc + legKm * frac,
        ms: leg.startMs + span * frac,
      });
    }
    if (n > 0) {
      const last = leg.coords[n - 1];
      points.push({
        lng: last[0],
        lat: last[1],
        km: tripKmAcc + legKm,
        ms: leg.endMs,
      });
    }
    tripKmAcc += legKm;
  }

  for (const s of stops) {
    points.push({ lng: s.lng, lat: s.lat, km: tripKmAcc, ms: s.ms });
  }

  points.sort((a, b) => a.ms - b.ms);

  const totalKm = Math.round(tripKmAcc) || Math.round(legs.reduce((n, l) => n + l.distanceM, 0) / 1000);
  const rangeStartMs = points[0]?.ms ?? fromMs;
  const rangeEndMs = points[points.length - 1]?.ms ?? toMs;

  return normalizeJourney({
    legs,
    trips,
    tripCount: trips.length,
    year,
    mapLabels,
    points,
    stops: stops.sort((a, b) => a.ms - b.ms),
    totalKm,
    rangeStartMs,
    rangeEndMs,
    title: opts.title ?? 'My journey',
  });
}

export function defaultYearRange(year: number): { fromMs: number; toMs: number } {
  return {
    fromMs: Date.UTC(year, 0, 1, 0, 0, 0),
    toMs: Date.UTC(year, 11, 31, 23, 59, 59),
  };
}

/** Backfill trips / labels for journeys saved before the reel export shape. */
export function normalizeJourney(journey: CleanedJourney): CleanedJourney {
  const legs = journey.legs ?? [];
  let trips = journey.trips;
  if (!trips?.length && legs.length > 0) {
    trips = groupLegsIntoTrips(legs.map(l => ({ ...l })));
  }
  if (!trips?.length) {
    return {
      ...journey,
      legs,
      trips: [],
      tripCount: 0,
      year: journey.year ?? new Date(journey.rangeStartMs ?? Date.now()).getUTCFullYear(),
      mapLabels: journey.mapLabels ?? [],
    };
  }

  const syncedLegs = trips.flatMap(t => t.legs);
  const year = journey.year ?? new Date(journey.rangeStartMs).getUTCFullYear();
  const tripCount = journey.tripCount ?? trips.length;
  const mapLabels = pickMapLabels(
    trips
      .filter(t => t.distanceM / 1000 >= MIN_LABEL_TRIP_KM)
      .map(t => ({
        lat: t.endLat,
        lng: t.endLng,
        label: nearestNamedCity(t.endLat, t.endLng) ?? t.endLabel,
        ms: t.endMs,
      })),
    22,
  );

  return {
    ...journey,
    legs: syncedLegs.length > 0 ? syncedLegs : legs,
    trips,
    tripCount,
    year,
    mapLabels,
  };
}