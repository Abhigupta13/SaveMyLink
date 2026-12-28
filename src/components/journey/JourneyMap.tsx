'use client';

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { Map as MlMap } from 'maplibre-gl';
import type { CleanedJourney, MapBasemap } from '@/lib/journey/types';
import { MAPLIBRE_WORKER_URL, STREET_STYLE_URL, satelliteStyle } from '@/lib/journey/mapStyle';
import {
  ensureDotLayers,
  ensureRouteLayers,
  journeyBounds,
  updateDot,
} from '@/lib/journey/routeLayers';

export type JourneyMapHandle = {
  setFrame: (lng: number, lat: number, follow: boolean, overview: boolean) => void;
  getMap: () => MlMap | null;
};

type Props = {
  journey: CleanedJourney;
  basemap: MapBasemap;
  interactive?: boolean;
  className?: string;
  onMap?: (map: MlMap | null) => void;
  onUserPan?: () => void;
  onRouteReady?: () => void;
};

const JourneyMap = forwardRef<JourneyMapHandle, Props>(function JourneyMap(
  {
    journey,
    basemap,
    interactive = true,
    className,
    onMap,
    onUserPan,
    onRouteReady,
  },
  ref,
) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const journeyKey = useRef('');
  const reducedMotion = useRef(false);
  const camLng = useRef<number | null>(null);
  const camLat = useRef<number | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const onMapRef = useRef(onMap);
  const onUserPanRef = useRef(onUserPan);
  const onRouteReadyRef = useRef(onRouteReady);

  useEffect(() => {
    onMapRef.current = onMap;
    onUserPanRef.current = onUserPan;
    onRouteReadyRef.current = onRouteReady;
  });

  const routeKey = (j: CleanedJourney) =>
    `${j.legs.length}-${j.totalKm}-${j.rangeEndMs}`;

  useEffect(() => {
    reducedMotion.current =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useImperativeHandle(ref, () => ({
    setFrame(lng, lat, follow, overview) {
      const map = mapRef.current;
      if (!map || !map.isStyleLoaded()) return;
      updateDot(map, lng, lat);

      if (overview) {
        const b = journeyBounds(journey);
        if (b) {
          map.fitBounds(b, {
            padding: { top: 120, bottom: 200, left: 40, right: 40 },
            duration: reducedMotion.current ? 0 : 800,
          });
        }
        return;
      }

      if (follow) {
        const smooth = !reducedMotion.current;
        if (smooth && camLng.current != null) {
          const t = 0.18;
          camLng.current = camLng.current + (lng - camLng.current) * t;
          camLat.current = camLat.current! + (lat - camLat.current!) * t;
          map.jumpTo({
            center: [camLng.current, camLat.current!],
            zoom: Math.max(map.getZoom(), 6),
          });
        } else {
          camLng.current = lng;
          camLat.current = lat;
          map.jumpTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 6) });
        }
      }
    },
    getMap() {
      return mapRef.current;
    },
  }));

  useEffect(() => {
    let dead = false;
    setMapError(null);
    void import('maplibre-gl/dist/maplibre-gl.css');
    void import('maplibre-gl').then(m => m.setWorkerUrl(MAPLIBRE_WORKER_URL));

    (async () => {
      if (!el.current) return;
      try {
        const canvas = document.createElement('canvas');
        if (!canvas.getContext('webgl2')) {
          setMapError('This device cannot run the map (WebGL2 required). Try a newer browser or phone.');
          return;
        }
      } catch {
        setMapError('Map unavailable on this device.');
        return;
      }

      const maplibregl = await import('maplibre-gl');
      if (dead || !el.current) return;
      maplibregl.setWorkerUrl(MAPLIBRE_WORKER_URL);

      const style = basemap === 'satellite' ? satelliteStyle() : STREET_STYLE_URL;
      const map = new maplibregl.Map({
        container: el.current,
        style,
        center: [journey.points[0]?.lng ?? 78, journey.points[0]?.lat ?? 20],
        zoom: 5,
        interactive,
        attributionControl: { compact: true },
        fadeDuration: 0,
      });
      if (dead) {
        map.remove();
        return;
      }
      mapRef.current = map;
      onMapRef.current?.(map);

      if (interactive) {
        map.on('dragstart', () => onUserPanRef.current?.());
      }

      const paintRoute = () => {
        if (dead) return;
        ensureRouteLayers(map, journey);
        const first = journey.points[0];
        if (first) {
          ensureDotLayers(map, first.lng, first.lat);
          camLng.current = first.lng;
          camLat.current = first.lat;
        }
        const b = journeyBounds(journey);
        if (b) map.fitBounds(b, { padding: 48, duration: 0 });
        journeyKey.current = routeKey(journey);
        onRouteReadyRef.current?.();
      };

      map.once('style.load', paintRoute);
    })();

    return () => {
      dead = true;
      onMapRef.current?.(null);
      mapRef.current?.remove();
      mapRef.current = null;
      journeyKey.current = '';
    };
    // Route data updates in the effect below; this only creates the map shell.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- journey intentionally omitted
  }, [basemap, interactive]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const key = routeKey(journey);
    if (key === journeyKey.current) return;
    ensureRouteLayers(map, journey);
    journeyKey.current = key;
    const b = journeyBounds(journey);
    if (b) map.fitBounds(b, { padding: 48, duration: 0 });
    onRouteReadyRef.current?.();
  }, [journey]);

  if (mapError) {
    return (
      <div className={`${className ?? ''} journey-map-unavailable`} role="alert">
        <p>{mapError}</p>
      </div>
    );
  }

  return (
    <div
      ref={el}
      className={className}
      role="img"
      aria-label="Map showing your journey route"
    />
  );
});

export default JourneyMap;