import { nearestCityLabel } from './cities';
import type { CleanedJourney, JourneyFrame } from './types';
import { BASE_PLAY_MS, videoTimingForSpeed, zoomoutProgress, type VideoTiming } from './speed';

export type PlaybackMode = 'paused' | 'forward' | 'backward';

export type PlaybackState = {
  progress: number;
  speed: number;
  mode: PlaybackMode;
  follow: boolean;
};

export function frameAtProgress(journey: CleanedJourney, progress: number): JourneyFrame {
  const p = Math.min(1, Math.max(0, progress));
  const pts = journey.points;
  if (pts.length === 0) {
    return { progress: 0, lng: 78, lat: 20, km: 0, ms: journey.rangeStartMs, stopIndex: 0 };
  }
  if (pts.length === 1) {
    const pt = pts[0];
    return {
      progress: p,
      lng: pt.lng,
      lat: pt.lat,
      km: pt.km,
      ms: pt.ms,
      stopIndex: 0,
    };
  }

  const idx = p * (pts.length - 1);
  const i0 = Math.floor(idx);
  const i1 = Math.min(pts.length - 1, i0 + 1);
  const t = idx - i0;
  const a = pts[i0];
  const b = pts[i1];
  const lng = a.lng + (b.lng - a.lng) * t;
  const lat = a.lat + (b.lat - a.lat) * t;
  const km = a.km + (b.km - a.km) * t;
  const ms = a.ms + (b.ms - a.ms) * t;

  let stopIndex = 0;
  for (let s = 0; s < journey.stops.length; s++) {
    if (journey.stops[s].ms <= ms) stopIndex = s;
  }

  return { progress: p, lng, lat, km, ms, stopIndex };
}

export function formatJourneyDate(ms: number, timeZone?: string): string {
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(new Date(ms));
}

export function readoutForFrame(frame: JourneyFrame, timeZone?: string) {
  return {
    date: formatJourneyDate(frame.ms, timeZone),
    place: nearestCityLabel(frame.lat, frame.lng),
    km: Math.round(frame.km),
  };
}

/** Advance progress for real-time playback (requestAnimationFrame). */
export function tickProgress(
  progress: number,
  mode: PlaybackMode,
  speed: number,
  deltaMs: number,
): number {
  if (mode === 'paused') return progress;
  const dir = mode === 'backward' ? -1 : 1;
  const step = (deltaMs / BASE_PLAY_MS) * speed * dir;
  const next = progress + step;
  if (next >= 1) return 1;
  if (next <= 0) return 0;
  return next;
}

export function stopCount(journey: CleanedJourney): number {
  return journey.stops.length;
}

export function progressAtStop(journey: CleanedJourney, stopIndex: number): number {
  if (journey.stops.length === 0) return 0;
  const targetMs = journey.stops[Math.max(0, Math.min(stopIndex, journey.stops.length - 1))].ms;
  const pts = journey.points;
  if (pts.length < 2) return 0;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].ms >= targetMs) return i / (pts.length - 1);
  }
  return 1;
}

/** Follow vs zoom-out, using the same speed as on-screen replay. */
export function videoPhase(progress: number, timing: VideoTiming = videoTimingForSpeed(2)): 'follow' | 'zoomout' {
  return progress >= zoomoutProgress(timing) ? 'zoomout' : 'follow';
}

export function videoProgressToRouteProgress(
  progress: number,
  timing: VideoTiming = videoTimingForSpeed(2),
): number {
  const zoomStart = zoomoutProgress(timing);
  if (progress <= zoomStart) return progress / zoomStart;
  return 1;
}