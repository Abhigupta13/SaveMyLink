import { normalizeJourney } from './clean';
import { haversineM, positionAlongPath } from './coords';
import { journeyBounds } from './routeLayers';
import type { CleanedJourney, JourneyMapLabel, JourneyTrip } from './types';
import { ROAD_LABEL } from './cities';
import { frameAtProgress, formatJourneyDate, videoPhase, videoProgressToRouteProgress } from './playback';
import { holdProgress, videoTimingForSpeed, zoomoutProgress, type VideoTiming } from './speed';

export type VideoDrawState = {
  phase: 'follow' | 'zoomout' | 'hold';
  completedTrips: number[];
  activeTripIndex: number | null;
  activeFrac: number;
  km: number;
  segmentKm: number;
  ms: number;
  lng: number;
  lat: number;
  dateLabel: string;
  visibleLabels: JourneyMapLabel[];
  zoom: number;
};

const DEFAULT_TIMING = videoTimingForSpeed(2);

function tripWeights(journey: CleanedJourney): number[] {
  return (journey.trips ?? []).map(
    t =>
      Math.max(t.distanceM, 400) * 0.7 +
      Math.max(t.endMs - t.startMs, 30 * 60_000) * 0.000015,
  );
}

function routeProgressToTripFraction(routeP: number, journey: CleanedJourney): { tripIndex: number; frac: number } {
  const trips = journey.trips ?? [];
  if (trips.length === 0) return { tripIndex: 0, frac: routeP };

  const weights = tripWeights(journey);
  const total = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (let i = 0; i < trips.length; i++) {
    const w = weights[i] / total;
    if (routeP <= acc + w + 1e-9) {
      const local = Math.min(1, Math.max(0, (routeP - acc) / w));
      return { tripIndex: i, frac: local };
    }
    acc += w;
  }
  return { tripIndex: trips.length - 1, frac: 1 };
}

function allCoords(trip: JourneyTrip): [number, number][] {
  const out: [number, number][] = [];
  for (const leg of trip.legs) {
    for (let i = 0; i < leg.coords.length; i++) {
      const c = leg.coords[i];
      const prev = out[out.length - 1];
      if (!prev || prev[0] !== c[0] || prev[1] !== c[1]) out.push(c);
    }
  }
  return out;
}

function positionAlongCoords(coords: [number, number][], frac: number): { lng: number; lat: number } {
  return positionAlongPath(coords, frac);
}

function kmAlongTrip(trip: JourneyTrip, frac: number): number {
  return (trip.distanceM / 1000) * frac;
}

/** Tight follow zoom: camera stays on the traveler, long-haul lines can run off-frame. */
export function zoomForLocalSpan(spanDeg: number): number {
  if (spanDeg > 12) return 5.35;
  if (spanDeg > 6) return 5.9;
  if (spanDeg > 3) return 6.55;
  if (spanDeg > 1.2) return 7.15;
  if (spanDeg > 0.45) return 7.75;
  return 8.15;
}

function localSpanDeg(coords: [number, number][], frac: number): number {
  if (coords.length === 0) return 0.3;
  const idx = Math.max(0, Math.min(coords.length - 1, Math.round(frac * (coords.length - 1))));
  const window = 18;
  const start = Math.max(0, idx - window);
  const end = Math.min(coords.length - 1, idx + 4);
  let minLng = coords[idx][0];
  let maxLng = coords[idx][0];
  let minLat = coords[idx][1];
  let maxLat = coords[idx][1];
  for (let i = start; i <= end; i++) {
    minLng = Math.min(minLng, coords[i][0]);
    maxLng = Math.max(maxLng, coords[i][0]);
    minLat = Math.min(minLat, coords[i][1]);
    maxLat = Math.max(maxLat, coords[i][1]);
  }
  return Math.max(maxLng - minLng, maxLat - minLat, 0.12);
}

export function boundsCamera(journey: CleanedJourney): { lng: number; lat: number; zoom: number } {
  const b = journeyBounds(journey);
  if (!b) return { lng: 78, lat: 22, zoom: 4.8 };
  const lng = (b[0][0] + b[1][0]) / 2;
  const lat = (b[0][1] + b[1][1]) / 2;
  const span = Math.max(b[1][0] - b[0][0], b[1][1] - b[0][1], 1);
  let zoom = 6.2;
  if (span > 28) zoom = 3.9;
  else if (span > 20) zoom = 4.55;
  else if (span > 14) zoom = 4.95;
  else if (span > 8) zoom = 5.35;
  else if (span > 4) zoom = 5.8;
  return { lng, lat: lat - span * 0.04, zoom };
}

function namedLabels(labels: JourneyMapLabel[]): JourneyMapLabel[] {
  return labels.filter(l => l.label && l.label !== ROAD_LABEL);
}

export function formatGoldDate(ms: number): string {
  const d = new Date(ms);
  const day = String(d.getDate()).padStart(2, '0');
  const month = d.toLocaleString('en-GB', { month: 'short' }).replace('.', '').toUpperCase();
  return `${day} ${month} ${d.getFullYear()}`;
}

export function videoSceneState(
  journey: CleanedJourney,
  videoProgress: number,
  timing: VideoTiming = DEFAULT_TIMING,
): VideoDrawState {
  const j = normalizeJourney(journey);
  const zoomStart = zoomoutProgress(timing);
  const holdStart = holdProgress(timing);
  const phaseRaw = videoPhase(videoProgress, timing);
  const phase = videoProgress >= holdStart ? 'hold' : phaseRaw === 'zoomout' ? 'zoomout' : 'follow';
  const labels = namedLabels(j.mapLabels ?? []);

  if (phase === 'hold') {
    const end = frameAtProgress(j, 1);
    const cam = boundsCamera(j);
    return {
      phase: 'hold',
      completedTrips: j.trips.map((_, i) => i),
      activeTripIndex: null,
      activeFrac: 1,
      km: j.totalKm,
      segmentKm: 0,
      ms: end.ms,
      lng: cam.lng,
      lat: cam.lat,
      dateLabel: formatGoldDate(end.ms),
      visibleLabels: labels,
      zoom: cam.zoom,
    };
  }

  if (phase === 'zoomout') {
    const end = frameAtProgress(j, 1);
    const t = (videoProgress - zoomStart) / (holdStart - zoomStart);
    const ease = t * t * (3 - 2 * t);
    const followEnd = videoSceneState(j, zoomStart - 0.001, timing);
    const cam = boundsCamera(j);
    return {
      phase: 'zoomout',
      completedTrips: j.trips.map((_, i) => i),
      activeTripIndex: null,
      activeFrac: 1,
      km: j.totalKm,
      segmentKm: 0,
      ms: end.ms,
      lng: followEnd.lng + (cam.lng - followEnd.lng) * ease,
      lat: followEnd.lat + (cam.lat - followEnd.lat) * ease,
      dateLabel: formatGoldDate(end.ms),
      visibleLabels: labels,
      zoom: followEnd.zoom + (cam.zoom - followEnd.zoom) * ease,
    };
  }

  if (j.trips.length === 0) {
    const frame = frameAtProgress(j, videoProgressToRouteProgress(videoProgress, timing));
    return {
      phase: 'follow',
      completedTrips: [],
      activeTripIndex: null,
      activeFrac: 0,
      km: Math.round(frame.km),
      segmentKm: 0,
      ms: frame.ms,
      lng: frame.lng,
      lat: frame.lat,
      dateLabel: formatGoldDate(frame.ms),
      visibleLabels: [],
      zoom: 7.2,
    };
  }

  const routeP = videoProgressToRouteProgress(videoProgress, timing);
  const { tripIndex, frac } = routeProgressToTripFraction(routeP, j);
  const trip = j.trips[tripIndex];
  const coords = allCoords(trip);
  const pos = positionAlongCoords(coords, frac);
  const ms = trip.startMs + (trip.endMs - trip.startMs) * frac;
  const completed = Array.from({ length: tripIndex }, (_, i) => i);
  const kmBefore = j.trips.slice(0, tripIndex).reduce((n, t) => n + t.distanceM, 0) / 1000;
  const km = Math.round(kmBefore + kmAlongTrip(trip, frac));
  const segmentKm = Math.round(kmAlongTrip(trip, frac));

  return {
    phase: 'follow',
    completedTrips: completed,
    activeTripIndex: tripIndex,
    activeFrac: frac,
    km,
    segmentKm,
    ms,
    lng: pos.lng,
    lat: pos.lat,
    dateLabel: formatGoldDate(ms),
    visibleLabels: labels.filter(l => {
      if (l.ms > ms) return false;
      if (frac >= 0.97) return true;
      const toDest = haversineM(
        { lat: l.lat, lng: l.lng },
        { lat: trip.endLat, lng: trip.endLng },
      );
      return toDest > 18_000;
    }),
    zoom: zoomForLocalSpan(localSpanDeg(coords, frac)),
  };
}

export type CameraKeyframe = { lng: number; lat: number; zoom: number };

export function buildSmoothedCameraPath(
  journey: CleanedJourney,
  frameCount: number,
  timing: VideoTiming = DEFAULT_TIMING,
): CameraKeyframe[] {
  const raw: CameraKeyframe[] = [];
  for (let i = 0; i < frameCount; i++) {
    const vp = i / frameCount;
    const s = videoSceneState(journey, vp, timing);
    raw.push({ lng: s.lng, lat: s.lat, zoom: s.zoom });
  }

  const smooth: CameraKeyframe[] = [];
  const alpha = 0.28;
  for (let i = 0; i < raw.length; i++) {
    if (i === 0) {
      smooth.push(raw[0]);
      continue;
    }
    const p = smooth[i - 1];
    const r = raw[i];
    smooth.push({
      lng: p.lng + (r.lng - p.lng) * alpha,
      lat: p.lat + (r.lat - p.lat) * alpha,
      zoom: p.zoom + (r.zoom - p.zoom) * alpha,
    });
  }
  return smooth;
}

export function formatKmHeader(km: number): string {
  return `${Math.round(km).toLocaleString()} km`;
}

export function formatKmParts(km: number): { n: string; unit: string } {
  return { n: Math.round(km).toLocaleString(), unit: 'km' };
}

export function formatVideoDate(ms: number): string {
  return formatJourneyDate(ms);
}

export function formatTimelineEnds(startMs: number, endMs: number): { start: string; end: string } {
  const fmt = (t: number) =>
    new Date(t).toLocaleString('en-GB', { month: 'short', year: 'numeric' }).replace('.', '').toUpperCase();
  return { start: fmt(startMs), end: fmt(endMs) };
}
