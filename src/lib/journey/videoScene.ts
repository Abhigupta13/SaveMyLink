import type { Map as MlMap } from 'maplibre-gl';
import { normalizeJourney } from './clean';
import { pathUpToFrac } from './coords';
import { ROAD_LABEL } from './cities';
import type { CleanedJourney, JourneyTrip } from './types';
import {
  type VideoDrawState,
  formatKmParts,
  formatTimelineEnds,
  videoSceneState,
} from './videoTiming';
import { videoTimingForSpeed, type VideoTiming } from './speed';

const GOLD = '#e4c36a';
const GOLD_DIM = 'rgba(228, 195, 106, 0.85)';

function strokeText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string,
  stroke: string,
  lineWidth: number,
) {
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = stroke;
  ctx.fillStyle = fill;
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
}

function withAlpha(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function allTripCoords(trip: JourneyTrip): [number, number][] {
  const out: [number, number][] = [];
  for (const leg of trip.legs) {
    for (const c of leg.coords) {
      const prev = out[out.length - 1];
      if (!prev || prev[0] !== c[0] || prev[1] !== c[1]) out.push(c);
    }
  }
  return out;
}

function drawPartialLine(
  ctx: CanvasRenderingContext2D,
  map: MlMap,
  coords: [number, number][],
  color: string,
  frac: number,
  width: number,
  outline: number,
) {
  const drawn = pathUpToFrac(coords, frac);
  if (drawn.length < 2) return;

  const drawSegs = (stroke: string, w: number) => {
    ctx.beginPath();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const p0 = map.project(drawn[0]);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < drawn.length; i++) {
      const p = map.project(drawn[i]);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  };

  drawSegs(withAlpha(color, 0.28), width * 2.6);
  if (outline > 0) drawSegs('rgba(8, 10, 14, 0.8)', width + outline);
  drawSegs(color, width);
}

const MIN_VIDEO_TRIP_M = 10_000;

function drawRoutes(ctx: CanvasRenderingContext2D, map: MlMap, journey: CleanedJourney, state: VideoDrawState, scale: number) {
  const trips = journey.trips ?? [];
  const w = 6.2 * scale;
  const outline = 3 * scale;
  const drawAll = trips.length <= 24;

  const worthDrawing = (idx: number) => {
    const trip = trips[idx];
    if (!trip) return false;
    if (drawAll || trip.distanceM >= MIN_VIDEO_TRIP_M) return true;
    return state.activeTripIndex === idx;
  };

  for (const idx of state.completedTrips) {
    if (!worthDrawing(idx)) continue;
    const trip = trips[idx];
    if (!trip) continue;
    drawPartialLine(ctx, map, allTripCoords(trip), trip.color, 1, w, outline);
  }

  if (state.activeTripIndex != null) {
    const trip = trips[state.activeTripIndex];
    if (trip) {
      drawPartialLine(ctx, map, allTripCoords(trip), trip.color, state.activeFrac, w, outline);
    }
  } else if (state.phase !== 'follow') {
    trips.forEach((trip, idx) => {
      if (!worthDrawing(idx)) return;
      drawPartialLine(ctx, map, allTripCoords(trip), trip.color, 1, w, outline);
    });
  }
}

function drawLabels(
  ctx: CanvasRenderingContext2D,
  map: MlMap,
  state: VideoDrawState,
  width: number,
  height: number,
  scale: number,
) {
  const font = `700 ${Math.round(28 * scale)}px system-ui, sans-serif`;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  const placed: { x: number; y: number }[] = [];

  for (const l of state.visibleLabels) {
    if (!l.label || l.label === ROAD_LABEL) continue;
    const pt = map.project([l.lng, l.lat]);
    const x = pt.x;
    const y = pt.y;
    if (x < 24 * scale || x > width - 24 * scale || y < 220 * scale || y > height - 120 * scale) continue;
    const tooClose = placed.some(p => Math.hypot(p.x - x, p.y - y) < 56 * scale);
    if (tooClose) continue;
    placed.push({ x, y });

    ctx.beginPath();
    ctx.fillStyle = '#ffffff';
    ctx.arc(x, y, 5.2 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1.4 * scale;
    ctx.stroke();

    const textW = ctx.measureText(l.label).width;
    const right = x + 14 * scale + textW < width - 16 * scale;
    const tx = right ? x + 14 * scale : x - 14 * scale - textW;
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1.2 * scale;
    ctx.moveTo(x + (right ? 6 : -6) * scale, y);
    ctx.lineTo(right ? tx - 2 * scale : tx + textW + 2 * scale, y);
    ctx.stroke();

    ctx.textAlign = 'left';
    strokeText(ctx, l.label, tx, y, '#ffffff', 'rgba(0,0,0,0.88)', 5 * scale);
  }
  ctx.textAlign = 'left';
}

function drawDot(
  ctx: CanvasRenderingContext2D,
  map: MlMap,
  lng: number,
  lat: number,
  scale: number,
) {
  const pt = map.project([lng, lat]);
  const x = pt.x;
  const y = pt.y;
  const r = 16 * scale;

  const glow = ctx.createRadialGradient(x, y, r * 0.15, x, y, r * 2.8);
  glow.addColorStop(0, 'rgba(255, 220, 90, 0.7)');
  glow.addColorStop(0.35, 'rgba(255, 180, 40, 0.35)');
  glow.addColorStop(1, 'rgba(255, 160, 20, 0)');
  ctx.beginPath();
  ctx.fillStyle = glow;
  ctx.arc(x, y, r * 2.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.fillStyle = '#fff6d4';
  ctx.arc(x, y, r * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f0b429';
  ctx.lineWidth = 3.2 * scale;
  ctx.stroke();
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  width: number,
  state: VideoDrawState,
  title: string,
  scale: number,
) {
  const cx = width / 2;
  const kmSize = Math.round(86 * scale);
  const unitSize = Math.round(42 * scale);
  const dateSize = Math.round(28 * scale);
  const titleSize = Math.round(42 * scale);
  const top = 72 * scale;
  const { n, unit } = formatKmParts(state.km);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  ctx.font = `800 ${kmSize}px system-ui, sans-serif`;
  const numW = ctx.measureText(n).width;
  ctx.font = `600 ${unitSize}px system-ui, sans-serif`;
  const unitW = ctx.measureText(` ${unit}`).width;
  const totalW = numW + unitW;
  const numX = cx - totalW / 2 + numW / 2;
  const unitX = cx - totalW / 2 + numW + unitW / 2;

  ctx.font = `800 ${kmSize}px system-ui, sans-serif`;
  strokeText(ctx, n, numX, top, '#ffffff', 'rgba(0,0,0,0.9)', 10 * scale);
  ctx.font = `600 ${unitSize}px system-ui, sans-serif`;
  strokeText(ctx, ` ${unit}`, unitX, top + (kmSize - unitSize) * 0.55, '#ffffff', 'rgba(0,0,0,0.88)', 7 * scale);

  const dateY = top + kmSize + 10 * scale;
  ctx.font = `600 ${dateSize}px system-ui, sans-serif`;
  const dateW = ctx.measureText(state.dateLabel).width;
  strokeText(ctx, state.dateLabel, cx, dateY, GOLD, 'rgba(0,0,0,0.75)', 4 * scale);

  ctx.strokeStyle = GOLD_DIM;
  ctx.lineWidth = 2 * scale;
  ctx.lineCap = 'round';
  const dash = 26 * scale;
  const gap = 16 * scale;
  const midY = dateY + dateSize * 0.45;
  ctx.beginPath();
  ctx.moveTo(cx - dateW / 2 - gap - dash, midY);
  ctx.lineTo(cx - dateW / 2 - gap, midY);
  ctx.moveTo(cx + dateW / 2 + gap, midY);
  ctx.lineTo(cx + dateW / 2 + gap + dash, midY);
  ctx.stroke();

  ctx.font = `700 ${titleSize}px Georgia, 'Times New Roman', serif`;
  const titleY = dateY + dateSize + 18 * scale;
  strokeText(ctx, title, cx, titleY, '#ffffff', 'rgba(0,0,0,0.9)', 7 * scale);
  ctx.textAlign = 'left';
}

function drawTimeline(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  startMs: number,
  endMs: number,
  nowMs: number,
  scale: number,
) {
  const y = height - 78 * scale;
  const x0 = 72 * scale;
  const x1 = width - 72 * scale;
  const span = Math.max(1, endMs - startMs);
  const frac = Math.min(1, Math.max(0, (nowMs - startMs) / span));
  const { start, end } = formatTimelineEnds(startMs, endMs);

  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.38)';
  ctx.lineWidth = 2.4 * scale;
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.stroke();

  const xNow = x0 + (x1 - x0) * frac;
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3.2 * scale;
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(xNow, y);
  ctx.stroke();

  ctx.beginPath();
  ctx.fillStyle = GOLD;
  ctx.arc(xNow, y, 5.5 * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = `600 ${Math.round(18 * scale)}px system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  strokeText(ctx, start, x0, y + 14 * scale, '#ffffff', 'rgba(0,0,0,0.75)', 3 * scale);
  ctx.textAlign = 'right';
  strokeText(ctx, end, x1, y + 14 * scale, '#ffffff', 'rgba(0,0,0,0.75)', 3 * scale);

  ctx.textAlign = 'center';
  ctx.font = `500 ${Math.round(16 * scale)}px system-ui, sans-serif`;
  strokeText(
    ctx,
    'Imagery: NASA Blue Marble',
    width / 2,
    y + 40 * scale,
    'rgba(255,255,255,0.78)',
    'rgba(0,0,0,0.65)',
    3 * scale,
  );
  ctx.textAlign = 'left';
}

export function applyVideoCamera(
  map: MlMap,
  center: [number, number],
  zoom: number,
) {
  map.jumpTo({ center, zoom, bearing: 0, pitch: 0 });
}

export function drawVideoScene(
  ctx: CanvasRenderingContext2D,
  map: MlMap,
  journey: CleanedJourney,
  videoProgress: number,
  title: string,
  width: number,
  height: number,
  timing: VideoTiming = videoTimingForSpeed(2),
) {
  const j = normalizeJourney(journey);
  const scale = width / 1080;
  const state = videoSceneState(j, videoProgress, timing);

  const mapCanvas = map.getCanvas();
  ctx.drawImage(mapCanvas, 0, 0, width, height);

  drawRoutes(ctx, map, j, state, scale);

  if (state.phase === 'follow') {
    drawDot(ctx, map, state.lng, state.lat, scale);
  }

  drawLabels(ctx, map, state, width, height, scale);
  drawHeader(ctx, width, state, title, scale);
  drawTimeline(ctx, width, height, j.rangeStartMs, j.rangeEndMs, state.ms, scale);

  return state;
}

export { videoSceneState, buildSmoothedCameraPath } from './videoTiming';
export type { VideoDrawState, CameraKeyframe } from './videoTiming';
