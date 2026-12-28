import type { Map as MlMap } from 'maplibre-gl';
import type { CleanedJourney } from './types';

export const ROUTE_SOURCE = 'journey-routes';
export const ROUTE_OUTLINE_LAYER = 'journey-routes-outline';
export const ROUTE_LINE_LAYER = 'journey-routes-line';
export const DOT_SOURCE = 'journey-dot';
export const DOT_GLOW_LAYER = 'journey-dot-glow';
export const DOT_CORE_LAYER = 'journey-dot-core';

export function routeGeoJson(journey: CleanedJourney): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: journey.legs.map(leg => ({
      type: 'Feature',
      properties: { color: leg.color },
      geometry: {
        type: 'LineString',
        coordinates: leg.coords,
      },
    })),
  };
}

export function journeyBounds(journey: CleanedJourney): [[number, number], [number, number]] | null {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const leg of journey.legs) {
    for (const [lng, lat] of leg.coords) {
      minLng = Math.min(minLng, lng);
      minLat = Math.min(minLat, lat);
      maxLng = Math.max(maxLng, lng);
      maxLat = Math.max(maxLat, lat);
    }
  }
  if (!Number.isFinite(minLng)) return null;
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function ensureRouteLayers(map: MlMap, journey: CleanedJourney) {
  const data = routeGeoJson(journey);
  const existing = map.getSource(ROUTE_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined;
  if (existing) {
    existing.setData(data);
    return;
  }

  map.addSource(ROUTE_SOURCE, { type: 'geojson', data });
  map.addLayer({
    id: ROUTE_OUTLINE_LAYER,
    type: 'line',
    source: ROUTE_SOURCE,
    paint: {
      'line-color': '#0f0f0f',
      'line-width': 5,
      'line-opacity': 0.55,
    },
  });
  map.addLayer({
    id: ROUTE_LINE_LAYER,
    type: 'line',
    source: ROUTE_SOURCE,
    paint: {
      'line-color': ['get', 'color'],
      'line-width': 3,
    },
  });
}

export function ensureDotLayers(map: MlMap, lng: number, lat: number) {
  const point: GeoJSON.Feature = {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Point', coordinates: [lng, lat] },
  };
  const existing = map.getSource(DOT_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined;
  if (existing) {
    existing.setData(point);
    return;
  }
  map.addSource(DOT_SOURCE, { type: 'geojson', data: point });
  map.addLayer({
    id: DOT_GLOW_LAYER,
    type: 'circle',
    source: DOT_SOURCE,
    paint: {
      'circle-radius': 14,
      'circle-color': '#ffffff',
      'circle-opacity': 0.35,
      'circle-blur': 0.6,
    },
  });
  map.addLayer({
    id: DOT_CORE_LAYER,
    type: 'circle',
    source: DOT_SOURCE,
    paint: {
      'circle-radius': 6,
      'circle-color': '#ffffff',
      'circle-stroke-width': 2,
      'circle-stroke-color': '#e08a6a',
    },
  });
}

export function updateDot(map: MlMap, lng: number, lat: number) {
  const src = map.getSource(DOT_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined;
  if (!src) return;
  src.setData({
    type: 'Feature',
    properties: {},
    geometry: { type: 'Point', coordinates: [lng, lat] },
  });
}