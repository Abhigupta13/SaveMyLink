import type { StyleSpecification } from 'maplibre-gl';
import { BLUE_MARBLE_ATTRIBUTION, EOX_ATTRIBUTION } from './types';

const BLUE_MARBLE_TILE =
  'https://gibs-a.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg';

export const RIVERS_GEOJSON_URL = '/journey/rivers.geojson';

const EOX_TILE =
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg';

export function satelliteStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    sources: {
      eox: {
        type: 'raster',
        tiles: [EOX_TILE],
        tileSize: 256,
        attribution: EOX_ATTRIBUTION,
      },
    },
    layers: [
      {
        id: 'eox',
        type: 'raster',
        source: 'eox',
        minzoom: 0,
        maxzoom: 16,
      },
    ],
  };
}

/** Basemap for reference-style video export (NASA Blue Marble + rivers). */
export function blueMarbleVideoStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      blueMarble: {
        type: 'raster',
        tiles: [BLUE_MARBLE_TILE],
        tileSize: 256,
        attribution: BLUE_MARBLE_ATTRIBUTION,
        maxzoom: 8,
      },
      rivers: {
        type: 'geojson',
        data: RIVERS_GEOJSON_URL,
      },
    },
    layers: [
      {
        id: 'blueMarble',
        type: 'raster',
        source: 'blueMarble',
        minzoom: 0,
        maxzoom: 22,
        paint: {
          'raster-saturation': 0.12,
          'raster-contrast': 0.08,
        },
      },
      {
        id: 'rivers',
        type: 'line',
        source: 'rivers',
        paint: {
          'line-color': '#8ab4c4',
          'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.8, 8, 2.5],
          'line-opacity': 0.65,
        },
      },
    ],
  };
}

export const STREET_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

export const MAPLIBRE_WORKER_URL = '/maplibre/maplibre-gl-worker.mjs';