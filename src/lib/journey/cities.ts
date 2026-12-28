import cityData from '@/data/journey-cities.json';
import type { JourneyMapLabel } from './types';

type CityRow = { n: string; lat: number; lng: number };

const CITIES: CityRow[] = cityData as CityRow[];

/** Fallback when JSON is unavailable (tests). */
const FALLBACK: { name: string; lat: number; lng: number }[] = [
  { name: 'Delhi', lat: 28.6139, lng: 77.209 },
  { name: 'Mumbai', lat: 19.076, lng: 72.8777 },
  { name: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
];

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const φ1 = (a.lat * Math.PI) / 180;
  const φ2 = (b.lat * Math.PI) / 180;
  const Δφ = ((b.lat - a.lat) * Math.PI) / 180;
  const Δλ = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(Δφ / 2) ** 2 +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

function cityList(): { name: string; lat: number; lng: number }[] {
  if (CITIES.length > 0) {
    return CITIES.map(c => ({ name: c.n, lat: c.lat, lng: c.lng }));
  }
  return FALLBACK;
}

export const ROAD_LABEL = 'On the road';

export function nearestCityLabel(lat: number, lng: number): string {
  return nearestNamedCity(lat, lng) ?? ROAD_LABEL;
}

export function nearestNamedCity(lat: number, lng: number): string | null {
  let best: string | null = null;
  let dMin = 70;
  for (const c of cityList()) {
    const d = haversineKm({ lat, lng }, c);
    if (d < dMin) {
      dMin = d;
      best = c.name;
    }
  }
  return best;
}

/** Drop labels that sit too close together in map space (approximate degrees). */
export function pickMapLabels(candidates: JourneyMapLabel[], max: number): JourneyMapLabel[] {
  const sorted = [...candidates]
    .filter(c => c.label && c.label !== ROAD_LABEL)
    .sort((a, b) => b.ms - a.ms);
  const kept: JourneyMapLabel[] = [];
  for (const c of sorted) {
    const tooClose = kept.some(
      k =>
        haversineKm({ lat: c.lat, lng: c.lng }, { lat: k.lat, lng: k.lng }) < 28 ||
        Math.abs(c.lng - k.lng) < 0.28,
    );
    if (!tooClose) kept.push(c);
    if (kept.length >= max) break;
  }
  return kept.sort((a, b) => a.ms - b.ms);
}

export const GEONAMES_NOTE =
  'City names are approximate and matched on your device (bundled place list).';