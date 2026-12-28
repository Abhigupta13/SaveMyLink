import { describe, test, expect } from 'vitest';
import { buildJourney, defaultYearRange, normalizeJourney } from '@/lib/journey/clean';
import { parseTimelineJson } from '@/lib/journey/parse';
import {
  frameAtProgress,
  tickProgress,
  videoPhase,
  videoProgressToRouteProgress,
  progressAtStop,
} from '@/lib/journey/playback';
import { holdProgress, videoTimingForSpeed, zoomoutProgress } from '@/lib/journey/speed';
import { SAMPLE_TIMELINE_JSON } from '@/lib/journey/sample';
import { haversineM, pathUpToFrac } from '@/lib/journey/coords';
import { satelliteStyle } from '@/lib/journey/mapStyle';
import { routeGeoJson } from '@/lib/journey/routeLayers';
import { pickMapLabels, nearestCityLabel } from '@/lib/journey/cities';
import { formatGoldDate, videoSceneState, zoomForLocalSpan } from '@/lib/journey/videoTiming';
import {
  clampRange,
  formatRangeLabel,
  isFullSpan,
  msToDateInput,
  spanInTimeline,
} from '@/lib/journey/years';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('journey parse and clean', () => {
  test('sample android export builds legs and respects year range', () => {
    const parsed = parseTimelineJson(SAMPLE_TIMELINE_JSON);
    expect(parsed.format).toBe('android');
    const year = 2026;
    const { fromMs, toMs } = defaultYearRange(year);
    const journey = buildJourney(parsed, { fromMs, toMs, hideHomeWork: true });
    expect(journey.legs.length).toBeGreaterThan(0);
    expect(journey.trips.length).toBeGreaterThan(0);
    expect(journey.tripCount).toBe(journey.trips.length);
    expect(journey.totalKm).toBeGreaterThan(1000);
    expect(journey.points.length).toBeGreaterThan(2);
    const lastKm = Math.round(journey.points.at(-1)?.km ?? 0);
    expect(lastKm).toBeLessThanOrEqual(journey.totalKm + 2);
  });

  test('hiding home/work drops HOME visit stops', () => {
    const parsed = parseTimelineJson(SAMPLE_TIMELINE_JSON);
    const { fromMs, toMs } = defaultYearRange(2026);
    const hidden = buildJourney(parsed, { fromMs, toMs, hideHomeWork: true });
    const shown = buildJourney(parsed, { fromMs, toMs, hideHomeWork: false });
    expect(shown.stops.length).toBeGreaterThanOrEqual(hidden.stops.length);
  });

  test('default span is the whole file, not a calendar year', () => {
    const parsed = parseTimelineJson(SAMPLE_TIMELINE_JSON);
    const span = spanInTimeline(parsed);
    const all = buildJourney(parsed, { fromMs: span.minMs, toMs: span.maxMs, hideHomeWork: true });
    const jan = buildJourney(parsed, {
      fromMs: new Date(2026, 0, 1).getTime(),
      toMs: new Date(2026, 0, 31, 23, 59, 59).getTime(),
      hideHomeWork: true,
    });
    expect(jan.totalKm).toBeLessThan(all.totalKm);
    expect(isFullSpan(span.minMs, span.maxMs, span.minMs, span.maxMs)).toBe(true);
  });

  test('empty year throws', () => {
    const parsed = parseTimelineJson(SAMPLE_TIMELINE_JSON);
    const { fromMs, toMs } = defaultYearRange(2010);
    expect(() => buildJourney(parsed, { fromMs, toMs, hideHomeWork: true })).toThrow(/No trips/);
  });

  test('bad json is rejected', () => {
    expect(() => parseTimelineJson('not json')).toThrow();
    expect(() => parseTimelineJson('{}')).toThrow(/Timeline/);
  });

  test('ios-shaped array parses', () => {
    const ios = JSON.stringify([
      {
        startTime: '2026-02-01T10:00:00.000Z',
        endTime: '2026-02-01T12:00:00.000Z',
        activity: {
          start: { latLng: '28.6139000°, 77.2090000°' },
          end: { latLng: '27.1767000°, 78.0081000°' },
          distanceMeters: 200000,
        },
        timelinePath: [
          { point: '28.0000000°, 77.5000000°', time: '2026-02-01T11:00:00.000Z' },
        ],
      },
    ]);
    const parsed = parseTimelineJson(ios);
    expect(parsed.format).toBe('ios');
    const journey = buildJourney(parsed, { ...defaultYearRange(2026), hideHomeWork: true });
    expect(journey.legs.length).toBe(1);
    expect(journey.legs[0].distanceM).toBe(200000);
  });
});

describe('journey playback', () => {
  const journey = () => {
    const parsed = parseTimelineJson(SAMPLE_TIMELINE_JSON);
    return buildJourney(parsed, { ...defaultYearRange(2026), hideHomeWork: true });
  };

  test('forward and backward tick stay in bounds', () => {
    expect(tickProgress(0.5, 'forward', 1, 1000)).toBeGreaterThan(0.5);
    expect(tickProgress(0.5, 'backward', 1, 1000)).toBeLessThan(0.5);
    expect(tickProgress(1, 'forward', 4, 5000)).toBe(1);
    expect(tickProgress(0, 'backward', 4, 5000)).toBe(0);
  });

  test('video phase follows the chosen speed', () => {
    const timing = videoTimingForSpeed(2);
    const zoom = zoomoutProgress(timing);
    expect(videoPhase(0, timing)).toBe('follow');
    expect(videoPhase(zoom - 0.01, timing)).toBe('follow');
    expect(videoPhase(0.95, timing)).toBe('zoomout');
    expect(videoProgressToRouteProgress(zoom, timing)).toBe(1);
  });

  test('frame at progress moves km forward', () => {
    const j = journey();
    const start = frameAtProgress(j, 0);
    const end = frameAtProgress(j, 1);
    expect(end.km).toBeGreaterThanOrEqual(start.km);
    if (j.stops.length > 1) {
      const p1 = progressAtStop(j, 1);
      expect(p1).toBeGreaterThan(0);
    }
  });
});

describe('map style', () => {
  test('satellite style is a raster maplibre spec with tilejson', () => {
    const style = satelliteStyle();
    expect(style.version).toBe(8);
    expect(style.sources?.eox?.type).toBe('raster');
    expect(style.layers?.some(l => l.type === 'raster')).toBe(true);
  });
});

describe('route layers', () => {
  test('many legs become one feature collection', () => {
    const parsed = parseTimelineJson(SAMPLE_TIMELINE_JSON);
    const journey = buildJourney(parsed, { ...defaultYearRange(2026), hideHomeWork: true });
    const fc = routeGeoJson(journey);
    expect(fc.features.length).toBe(journey.legs.length);
    expect(fc.features[0].properties?.color).toBeTruthy();
  });
});

describe('real timeline file', () => {
  const path = join('D:', 'AllYouNeed', 'Timeline.json');
  const hasFile = (() => {
    try {
      readFileSync(path);
      return true;
    } catch {
      return false;
    }
  })();

  test.skipIf(!hasFile)('2026 km matches total on disk export', () => {
    const text = readFileSync(path, 'utf8');
    const parsed = parseTimelineJson(text);
    const journey = buildJourney(parsed, { ...defaultYearRange(2026), hideHomeWork: true });
    const lastKm = Math.round(journey.points.at(-1)?.km ?? 0);
    expect(lastKm).toBeLessThanOrEqual(journey.totalKm + 1);
    expect(journey.totalKm).toBeGreaterThan(100);
    expect(journey.legs.length).toBeLessThan(4000);
  });
});

describe('normalize journey', () => {
  test('backfills trips on legacy cached shape', () => {
    const parsed = parseTimelineJson(SAMPLE_TIMELINE_JSON);
    const built = buildJourney(parsed, { ...defaultYearRange(2026), hideHomeWork: true, year: 2026 });
    const legacy = { ...built, trips: undefined as unknown as typeof built.trips };
    const fixed = normalizeJourney(legacy);
    expect(fixed.trips.length).toBeGreaterThan(0);
    expect(fixed.mapLabels).toBeDefined();
  });
});

describe('video timing', () => {
  test('scene states cover follow zoomout and hold', () => {
    const parsed = parseTimelineJson(SAMPLE_TIMELINE_JSON);
    const journey = buildJourney(parsed, { ...defaultYearRange(2026), hideHomeWork: true, year: 2026 });
    const timing = videoTimingForSpeed(2);
    expect(videoSceneState(journey, 0, timing).phase).toBe('follow');
    expect(videoSceneState(journey, zoomoutProgress(timing), timing).phase).toBe('zoomout');
    expect(videoSceneState(journey, 0.99, timing).phase).toBe('hold');
    expect(videoSceneState(journey, 0.99, timing).dateLabel).toMatch(/^\d{2} [A-Z]{3} \d{4}$/);
    expect(videoSceneState(journey, 0.2, timing).zoom).toBeGreaterThanOrEqual(5.3);
    expect(holdProgress(timing)).toBeGreaterThan(zoomoutProgress(timing));
  });

  test('faster speed makes a shorter video', () => {
    expect(videoTimingForSpeed(1).totalSeconds).toBeGreaterThan(videoTimingForSpeed(2).totalSeconds);
    expect(videoTimingForSpeed(8).totalSeconds).toBeLessThan(videoTimingForSpeed(4).totalSeconds);
  });

  test('gold date is padded uppercase', () => {
    expect(formatGoldDate(new Date(2026, 4, 3, 15).getTime())).toBe('03 MAY 2026');
  });

  test('local follow zoom stays tight', () => {
    expect(zoomForLocalSpan(0.2)).toBeGreaterThanOrEqual(8);
    expect(zoomForLocalSpan(15)).toBeLessThan(6);
  });
});

describe('city labels', () => {
  test('Gurgaon is not labelled as Delhi', () => {
    expect(nearestCityLabel(28.4595, 77.0266)).toBe('Gurgaon');
  });

  test('Bokaro is not labelled as Dhanbad', () => {
    expect(nearestCityLabel(23.6693, 86.1511)).toBe('Bokaro');
  });

  test('pickMapLabels skips unnamed road points', () => {
    const labels = pickMapLabels(
      [
        { lat: 28.61, lng: 77.21, label: 'On the road', ms: 1 },
        { lat: 19.08, lng: 72.88, label: 'Mumbai', ms: 2 },
      ],
      4,
    );
    expect(labels.every(l => l.label !== 'On the road')).toBe(true);
    expect(labels.some(l => l.label === 'Mumbai')).toBe(true);
  });

  test('pickMapLabels avoids stacked names', () => {
    const labels = pickMapLabels(
      [
        { lat: 28.61, lng: 77.21, label: 'Delhi', ms: 1 },
        { lat: 28.62, lng: 77.22, label: 'Near', ms: 2 },
        { lat: 19.08, lng: 72.88, label: 'Mumbai', ms: 3 },
      ],
      2,
    );
    expect(labels.length).toBeLessThanOrEqual(2);
  });
});

describe('date range helpers', () => {
  test('clampRange swaps inverted bounds', () => {
    const r = clampRange(2_000, 1_000, 0, 5_000);
    expect(r.fromMs).toBeLessThanOrEqual(r.toMs);
  });

  test('formatRangeLabel drops the first year when both ends match', () => {
    expect(formatRangeLabel(new Date(2026, 0, 2).getTime(), new Date(2026, 5, 8).getTime())).toMatch(
      /Jan.*Jun 2026/,
    );
    expect(msToDateInput(new Date(2026, 4, 3).getTime())).toBe('2026-05-03');
  });
});

describe('coords', () => {
  test('haversine is sensible for ~1° latitude', () => {
    const m = haversineM({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });
    expect(m).toBeGreaterThan(110_000);
    expect(m).toBeLessThan(112_000);
  });

  test('pathUpToFrac follows distance so clustered points do not finish early', () => {
    const coords: [number, number][] = [
      [77, 28],
      [77.01, 28],
      [78, 28],
      [78.001, 28],
      [78.002, 28],
    ];
    const half = pathUpToFrac(coords, 0.5);
    const last = half[half.length - 1];
    expect(last[0]).toBeLessThan(77.6);
  });
});