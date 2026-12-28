export type LngLat = { lng: number; lat: number };

export type JourneyLeg = {
  id: string;
  mode: string;
  coords: [number, number][];
  color: string;
  distanceM: number;
  startMs: number;
  endMs: number;
  tripId: string;
};

export type JourneyTrip = {
  id: string;
  legs: JourneyLeg[];
  color: string;
  distanceM: number;
  startMs: number;
  endMs: number;
  endLat: number;
  endLng: number;
  endLabel: string;
};

export type JourneyMapLabel = {
  lat: number;
  lng: number;
  label: string;
  ms: number;
};

export type JourneyStop = {
  ms: number;
  lng: number;
  lat: number;
  label: string;
};

export type JourneyFrame = {
  /** 0–1 along playback (not wall-clock) */
  progress: number;
  lng: number;
  lat: number;
  km: number;
  ms: number;
  stopIndex: number;
};

export type CleanedJourney = {
  legs: JourneyLeg[];
  trips: JourneyTrip[];
  tripCount: number;
  year: number;
  mapLabels: JourneyMapLabel[];
  points: { lng: number; lat: number; km: number; ms: number; gap?: boolean }[];
  stops: JourneyStop[];
  totalKm: number;
  rangeStartMs: number;
  rangeEndMs: number;
  title: string;
};

export type MapBasemap = 'satellite' | 'street';

export const JOURNEY_LEG_COLORS = [
  '#00e5ff',
  '#ff3dff',
  '#ffe600',
  '#39ff14',
  '#ff4d4d',
  '#4d94ff',
  '#ff9900',
  '#b366ff',
] as const;

export const BLUE_MARBLE_ATTRIBUTION =
  'Imagery: NASA Blue Marble / Natural Earth';

export const JOURNEY_DISTANCE_NOTE =
  'Distance includes straight-line estimates for unlogged legs';

export const EOX_ATTRIBUTION =
  'EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)';

export const OPENFREE_ATTRIBUTION =
  'OpenFreeMap © OpenMapTiles Data from OpenStreetMap';