import type { LngLat } from './types';

/** Parse Android `"45°, 9°"` or iOS `geo:45,9`. */
export function parseCoordString(raw: unknown): LngLat | null {
  if (raw == null) return null;
  if (typeof raw === 'object' && raw !== null && 'latLng' in raw) {
    return parseCoordString((raw as { latLng: string }).latLng);
  }
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (s.startsWith('geo:')) s = s.slice(4);
  const parts = s.split(/[,;]/).map(p => p.replace(/[^\d.+-]/g, '')).filter(Boolean);
  if (parts.length < 2) return null;
  const lat = Number(parts[0]);
  const lng = Number(parts[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export function haversineM(a: LngLat, b: LngLat): number {
  const R = 6371000;
  const φ1 = (a.lat * Math.PI) / 180;
  const φ2 = (b.lat * Math.PI) / 180;
  const Δφ = ((b.lat - a.lat) * Math.PI) / 180;
  const Δλ = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(Δφ / 2) ** 2 +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

export function distKm(a: LngLat, b: LngLat): number {
  return haversineM(a, b) / 1000;
}

/** Walk a path by distance, not point count, so clustered GPS at a city does not jump the line ahead. */
export function pathUpToFrac(coords: [number, number][], frac: number): [number, number][] {
  if (coords.length === 0) return [];
  if (coords.length === 1 || frac <= 0) return [coords[0]];
  if (frac >= 1) return coords;

  const segLens: number[] = [];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const d = haversineM(
      { lng: coords[i - 1][0], lat: coords[i - 1][1] },
      { lng: coords[i][0], lat: coords[i][1] },
    );
    segLens.push(d);
    total += d;
  }
  if (total <= 0) return [coords[0]];

  let remain = total * frac;
  const out: [number, number][] = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    const len = segLens[i - 1];
    if (remain <= len) {
      const t = len <= 0 ? 1 : remain / len;
      out.push([
        coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t,
        coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t,
      ]);
      return out;
    }
    out.push(coords[i]);
    remain -= len;
  }
  return coords;
}

export function positionAlongPath(coords: [number, number][], frac: number): { lng: number; lat: number } {
  const cut = pathUpToFrac(coords, frac);
  const last = cut[cut.length - 1] ?? coords[0] ?? [78, 20];
  return { lng: last[0], lat: last[1] };
}