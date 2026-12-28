'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { Settings2 } from 'lucide-react';
import ExportGuide from '@/components/journey/ExportGuide';
import JourneyMap, { type JourneyMapHandle } from '@/components/journey/JourneyMap';
import PlayerControls from '@/components/journey/PlayerControls';
import JourneyOptions from '@/components/journey/JourneyOptions';
import SaveVideo from '@/components/journey/SaveVideo';
import { normalizeJourney } from '@/lib/journey/clean';
import {
  cancelJourneyWorkerJobs,
  loadAndBuildFromFile,
  rebuildFromCache,
  workerLoadText,
} from '@/lib/journey/journeyWorkerClient';
import {
  frameAtProgress,
  readoutForFrame,
  tickProgress,
  progressAtStop,
} from '@/lib/journey/playback';
import { SAMPLE_TIMELINE_JSON } from '@/lib/journey/sample';
import { deleteJourney, JOURNEY_SCHEMA_VERSION, loadJourney, saveJourney } from '@/lib/journey/store';
import type { CleanedJourney, MapBasemap } from '@/lib/journey/types';
import {
  downloadBlob,
  encodeCanvasToMp4,
  pickVideoExport,
  saveOrShareMp4,
} from '@/lib/journey/exportVideo';
import {
  applyVideoCamera,
  buildSmoothedCameraPath,
  drawVideoScene,
} from '@/lib/journey/videoScene';
import { videoSceneState } from '@/lib/journey/videoTiming';
import { blueMarbleVideoStyle } from '@/lib/journey/mapStyle';
import { clampRange, formatRangeLabel, type TimelineSpan } from '@/lib/journey/years';
import { DEFAULT_JOURNEY_SPEED, holdProgress, videoTimingForSpeed } from '@/lib/journey/speed';
import type { Map as MlMap } from 'maplibre-gl';
import '@/styles/journey.css';

type Screen = 'guide' | 'loading' | 'player' | 'error';

export default function JourneyClient() {
  const { data: session, status: sessionStatus } = useSession();
  const userId = (session?.user as { id?: string } | undefined)?.id ?? '';

  const [screen, setScreen] = useState<Screen>('guide');
  const [error, setError] = useState<string | null>(null);
  const [journey, setJourney] = useState<CleanedJourney | null>(null);
  const [fromMs, setFromMs] = useState(0);
  const [toMs, setToMs] = useState(0);
  const [fileMinMs, setFileMinMs] = useState(0);
  const [fileMaxMs, setFileMaxMs] = useState(0);
  const [hideHomeWork, setHideHomeWork] = useState(true);
  const [basemap, setBasemap] = useState<MapBasemap>('satellite');
  const [videoTitle, setVideoTitle] = useState('My Travel Timeline');

  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [direction, setDirection] = useState<'forward' | 'backward'>('forward');
  const [speed, setSpeed] = useState(DEFAULT_JOURNEY_SPEED);
  const [follow, setFollow] = useState(true);

  const [optionsOpen, setOptionsOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportReady, setExportReady] = useState<{ url: string; filename: string } | null>(null);
  const exportReadyUrl = useRef<string | null>(null);
  const [loadLabel, setLoadLabel] = useState('Reading your Timeline…');
  const [rebuilding, setRebuilding] = useState(false);
  const [readout, setReadout] = useState<{ date: string; place: string; km: number } | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const rawTextRef = useRef<string | null>(null);
  const mapUiRef = useRef<JourneyMapHandle>(null);
  const mlMapRef = useRef<MlMap | null>(null);
  const exportMapHost = useRef<HTMLDivElement>(null);
  const previewMapHost = useRef<HTMLDivElement>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [videoPreviewLoading, setVideoPreviewLoading] = useState(false);
  const rafRef = useRef<number>(0);
  const lastTick = useRef<number>(0);
  const lastUiTick = useRef<number>(0);
  const abortExport = useRef<AbortController | null>(null);
  const progressRef = useRef(0);
  const playingRef = useRef(false);
  const directionRef = useRef<'forward' | 'backward'>('forward');
  const speedRef = useRef(DEFAULT_JOURNEY_SPEED);
  const followRef = useRef(true);
  const journeyRef = useRef<CleanedJourney | null>(null);
  const [parsedReady, setParsedReady] = useState(false);
  const saveOpenRef = useRef(false);

  const buildOpts = useCallback((start: number, end: number, hide: boolean, title: string) => {
    return {
      fromMs: start,
      toMs: end,
      hideHomeWork: hide,
      title: title || 'My Travel Timeline',
      year: new Date(end).getFullYear(),
    };
  }, []);

  const applySpan = useCallback((span: TimelineSpan, start: number, end: number) => {
    const clamped = clampRange(start, end, span.minMs, span.maxMs);
    setFileMinMs(span.minMs);
    setFileMaxMs(span.maxMs);
    setFromMs(clamped.fromMs);
    setToMs(clamped.toMs);
    return clamped;
  }, []);

  useEffect(() => {
    void import('maplibre-gl');
  }, []);

  const generateVideoPreview = useCallback(async (source?: CleanedJourney | null) => {
    const j = source ?? journey;
    if (!j) return;
    setVideoPreviewLoading(true);
    setVideoPreviewUrl(null);
    const host = previewMapHost.current;
    if (!host) {
      setVideoPreviewLoading(false);
      return;
    }
    try {
      const maplibregl = await import('maplibre-gl');
      maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');
      const map = new maplibregl.Map({
        container: host,
        style: blueMarbleVideoStyle(),
        center: [j.points[0]?.lng ?? 78, j.points[0]?.lat ?? 20],
        zoom: 4,
        interactive: false,
        fadeDuration: 0,
        pixelRatio: 1,
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });
      await new Promise<void>((res, rej) => {
        map.once('style.load', () => res());
        map.on('error', () => rej(new Error('Preview map failed.')));
      });
      const timing = videoTimingForSpeed(speed);
      const holdVp = Math.min(0.99, holdProgress(timing) + 0.02);
      const hold = videoSceneState(j, holdVp, timing);
      applyVideoCamera(map, [hold.lng, hold.lat], hold.zoom);
      await new Promise<void>(r => {
        map.once('idle', () => r());
        setTimeout(r, 400);
      });
      const canvas = document.createElement('canvas');
      canvas.width = 360;
      canvas.height = 640;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        drawVideoScene(ctx, map, j, holdVp, videoTitle, 360, 640, timing);
        setVideoPreviewUrl(canvas.toDataURL('image/jpeg', 0.82));
      }
      map.remove();
    } catch {
      setVideoPreviewUrl(null);
    } finally {
      setVideoPreviewLoading(false);
    }
  }, [journey, videoTitle, speed]);

  useEffect(() => {
    playingRef.current = playing;
    directionRef.current = direction;
    speedRef.current = speed;
    followRef.current = follow;
    journeyRef.current = journey;
  }, [playing, direction, speed, follow, journey]);

  useEffect(() => {
    const active = screen === 'player';
    document.body.classList.toggle('journey-active', active);
    return () => document.body.classList.remove('journey-active');
  }, [screen]);

  useEffect(() => {
    saveOpenRef.current = saveOpen;
  }, [saveOpen]);

  useEffect(() => {
    if (!userId) return;
    (async () => {
      const stored = await loadJourney(userId);
      if (stored?.journey) {
        setJourney(stored.journey);
        setFromMs(stored.fromMs);
        setToMs(stored.toMs);
        setFileMinMs(stored.fileMinMs);
        setFileMaxMs(stored.fileMaxMs);
        setHideHomeWork(stored.hideHomeWork);
        setVideoTitle(stored.journey.title);
        setScreen('player');
        progressRef.current = 0;
        setProgress(0);
        setReadout(readoutForFrame(frameAtProgress(stored.journey, 0)));
      }
    })().catch(() => {});
  }, [userId]);

  const syncFrameUi = useCallback((p: number, j: CleanedJourney) => {
    const frame = frameAtProgress(j, p);
    mapUiRef.current?.setFrame(frame.lng, frame.lat, followRef.current, false);
    setReadout(readoutForFrame(frame));
    setProgress(p);
  }, []);

  const handleRouteReady = useCallback(() => {
    const j = journeyRef.current;
    if (j) syncFrameUi(progressRef.current, j);
  }, [syncFrameUi]);

  const persistCleaned = useCallback(
    (cleaned: CleanedJourney, hide: boolean, span: TimelineSpan, start: number, end: number) => {
      const journeyNorm = normalizeJourney(cleaned);
      setJourney(journeyNorm);
      setError(null);
      applySpan(span, start, end);
      if (userId) {
        const clamped = clampRange(start, end, span.minMs, span.maxMs);
        saveJourney({
          userId,
          savedAt: Date.now(),
          journey: journeyNorm,
          hideHomeWork: hide,
          fromMs: clamped.fromMs,
          toMs: clamped.toMs,
          fileMinMs: span.minMs,
          fileMaxMs: span.maxMs,
          schemaVersion: JOURNEY_SCHEMA_VERSION,
        }).catch(() => {});
      }
    },
    [userId, applySpan],
  );

  const applyBuiltJourney = useCallback(
    (cleaned: CleanedJourney, hide: boolean, span: TimelineSpan, start: number, end: number) => {
      persistCleaned(cleaned, hide, span, start, end);
      progressRef.current = 0;
      setProgress(0);
      syncFrameUi(0, cleaned);
    },
    [persistCleaned, syncFrameUi],
  );

  useEffect(() => {
    if (!playing || !journey) return;

    const loop = (now: number) => {
      const dt = lastTick.current ? now - lastTick.current : 0;
      lastTick.current = now;
      const j = journeyRef.current;
      if (!j) return;

      const dir = directionRef.current;
      const mode = playingRef.current ? dir : 'paused';
      let next = tickProgress(progressRef.current, mode, speedRef.current, dt);
      if (next >= 1 && dir === 'forward') {
        next = 1;
        setPlaying(false);
        playingRef.current = false;
      }
      if (next <= 0 && dir === 'backward') {
        next = 0;
        setPlaying(false);
        playingRef.current = false;
      }
      progressRef.current = next;

      const frame = frameAtProgress(j, next);
      mapUiRef.current?.setFrame(frame.lng, frame.lat, followRef.current, false);

      if (now - lastUiTick.current > 100) {
        lastUiTick.current = now;
        setReadout(readoutForFrame(frame));
        setProgress(next);
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    lastTick.current = 0;
    lastUiTick.current = 0;
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [playing, journey]);

  const ingestText = async (text: string) => {
    setScreen('loading');
    setLoadLabel('Finding trips…');
    setError(null);
    await new Promise<void>(r => requestAnimationFrame(() => r()));
    try {
      rawTextRef.current = text;
      const span = await workerLoadText(text, setLoadLabel);
      setParsedReady(true);
      const cleaned = await rebuildFromCache(
        buildOpts(span.minMs, span.maxMs, hideHomeWork, videoTitle),
        setLoadLabel,
      );
      applyBuiltJourney(cleaned, hideHomeWork, span, span.minMs, span.maxMs);
      setScreen('player');
    } catch (e) {
      if ((e as Error).message === 'Cancelled') {
        setScreen('guide');
        return;
      }
      setError(e instanceof Error ? e.message : 'Could not read this file.');
      setScreen('error');
    }
  };

  const onFile = async (file: File) => {
    setScreen('loading');
    setError(null);
    setParsedReady(false);
    rawTextRef.current = null;
    const mb = file.size / (1024 * 1024);
    setLoadLabel(mb >= 1 ? `Reading ${mb.toFixed(1)} MB…` : 'Reading file…');
    await new Promise<void>(r => requestAnimationFrame(() => r()));
    try {
      const { span, journey: cleaned } = await loadAndBuildFromFile(
        file,
        s => buildOpts(s.minMs, s.maxMs, hideHomeWork, videoTitle),
        setLoadLabel,
      );
      setParsedReady(true);
      applyBuiltJourney(cleaned, hideHomeWork, span, span.minMs, span.maxMs);
      setScreen('player');
    } catch (e) {
      if ((e as Error).message === 'Cancelled') {
        setScreen('guide');
        return;
      }
      setError(e instanceof Error ? e.message : 'Could not read this file.');
      setScreen('error');
    }
  };

  const rerunOptions = async (start: number, end: number, hide: boolean, title: string) => {
    if (!parsedReady && rawTextRef.current) {
      await ingestText(rawTextRef.current);
      return;
    }
    if (!parsedReady) return;
    setRebuilding(true);
    setPlaying(false);
    try {
      const span = { minMs: fileMinMs, maxMs: fileMaxMs };
      const clamped = clampRange(start, end, span.minMs, span.maxMs);
      const cleaned = await rebuildFromCache(
        buildOpts(clamped.fromMs, clamped.toMs, hide, title),
        setLoadLabel,
      );
      applyBuiltJourney(cleaned, hide, span, clamped.fromMs, clamped.toMs);
      if (saveOpenRef.current) void generateVideoPreview(cleaned);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read this file.');
      setScreen('error');
    } finally {
      setRebuilding(false);
    }
  };

  const clearExportReady = useCallback(() => {
    if (exportReadyUrl.current) {
      URL.revokeObjectURL(exportReadyUrl.current);
      exportReadyUrl.current = null;
    }
    setExportReady(null);
  }, []);

  const runExport = async () => {
    if (!journey) return;
    const exportJourney = normalizeJourney(journey);
    clearExportReady();
    setExportError(null);
    setExporting(true);
    setExportPct(0);
    abortExport.current = new AbortController();

    try {
      const spec = await pickVideoExport();

      const host = exportMapHost.current;
      if (!host) throw new Error('Export surface missing.');

      const maplibregl = await import('maplibre-gl');
      maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

      let exportMap: MlMap | null = null;
      try {
        exportMap = new maplibregl.Map({
          container: host,
          style: blueMarbleVideoStyle(),
          center: [exportJourney.points[0]?.lng ?? 78, exportJourney.points[0]?.lat ?? 20],
          zoom: 6.5,
          interactive: false,
          fadeDuration: 0,
          pixelRatio: 1,
          canvasContextAttributes: { preserveDrawingBuffer: true },
        });

        await new Promise<void>((res, rej) => {
          exportMap!.once('style.load', () => res());
          exportMap!.on('error', () => rej(new Error('Map failed during export.')));
        });

        const timing = videoTimingForSpeed(speed);
        const seconds = timing.totalSeconds;
        const frames = Math.round(spec.fps * seconds);
        const cameraPath = buildSmoothedCameraPath(exportJourney, frames, timing);
        const canvas = document.createElement('canvas');

        const waitTiles = (force: boolean) =>
          new Promise<void>(resolve => {
            if (!force && exportMap!.loaded()) {
              requestAnimationFrame(() => resolve());
              return;
            }
            const t = window.setTimeout(() => resolve(), 140);
            exportMap!.once('idle', () => {
              window.clearTimeout(t);
              resolve();
            });
          });

        let lastPctShown = -1;
        let lastCam = cameraPath[0];
        const filename = `${videoTitle.replace(/[^\w.-]+/g, '_') || 'journey'}.mp4`;

        const { blob } = await encodeCanvasToMp4(
          canvas,
          spec,
          seconds,
          async (frameIndex, total) => {
            if (abortExport.current?.signal.aborted) return;
            const vp = frameIndex / total;
            const cam = cameraPath[frameIndex] ?? cameraPath[cameraPath.length - 1];
            applyVideoCamera(exportMap!, [cam.lng, cam.lat], cam.zoom);
            const zoomJump = !lastCam || Math.abs(lastCam.zoom - cam.zoom) > 0.35;
            const panJump =
              !lastCam || Math.hypot(lastCam.lng - cam.lng, lastCam.lat - cam.lat) > 0.65;
            await waitTiles(frameIndex === 0 || zoomJump || panJump);
            lastCam = cam;

            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            drawVideoScene(
              ctx,
              exportMap!,
              exportJourney,
              vp,
              videoTitle,
              canvas.width,
              canvas.height,
              timing,
            );
            const pct = Math.round((frameIndex / total) * 100);
            if (pct >= lastPctShown + 2 || pct === 100) {
              lastPctShown = pct;
              setExportPct(pct);
            }
          },
          abortExport.current.signal,
        );

        const { Capacitor } = await import('@capacitor/core');
        if (Capacitor.isNativePlatform()) {
          await saveOrShareMp4(blob, filename);
          setSaveOpen(false);
        } else {
          const url = URL.createObjectURL(blob);
          exportReadyUrl.current = url;
          setExportReady({ url, filename });
          downloadBlob(blob, filename);
        }
      } finally {
        exportMap?.remove();
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setExportError(e instanceof Error ? e.message : 'Export failed.');
      }
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    if (screen !== 'player') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        setPlaying(p => !p);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        progressRef.current = Math.max(0, progressRef.current - 0.02);
        if (journeyRef.current) syncFrameUi(progressRef.current, journeyRef.current);
        setPlaying(false);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        progressRef.current = Math.min(1, progressRef.current + 0.02);
        if (journeyRef.current) syncFrameUi(progressRef.current, journeyRef.current);
        setPlaying(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, syncFrameUi]);

  if (sessionStatus === 'loading') {
    return (
      <main className="page journey-page">
        <div className="empty-state">
          <p>Loading…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="page journey-page">
      <header className="journey-head">
        <div>
          <h1 className="page-title">My Journey</h1>
          <p className="page-subtitle">Replay your Timeline and save a Reel</p>
        </div>
        {(screen === 'player' || (screen === 'guide' && journey)) && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => setOptionsOpen(true)}
            aria-label="Journey options"
          >
            <Settings2 size={20} />
          </button>
        )}
      </header>

      <input
        ref={fileRef}
        type="file"
        accept=".json,.zip,application/json"
        className="journey-file-input"
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />

      {screen === 'guide' && (
        <ExportGuide
          onPickFile={() => fileRef.current?.click()}
          onSample={() => {
            ingestText(SAMPLE_TIMELINE_JSON);
          }}
          onBackToPlayer={journey ? () => setScreen('player') : undefined}
        />
      )}

      {screen === 'loading' && (
        <div className="empty-state journey-loading">
          <p aria-live="polite">{loadLabel}</p>
          <p className="journey-legal">Keep this tab open. Your file is processed on this device only.</p>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              cancelJourneyWorkerJobs();
              setScreen('guide');
            }}
          >
            Cancel
          </button>
        </div>
      )}

      {screen === 'error' && (
        <div className="empty-state">
          <p className="journey-warn">{error}</p>
          <button type="button" className="btn-primary" onClick={() => setScreen('guide')}>
            Try Again
          </button>
        </div>
      )}

      {screen === 'player' && journey && readout && (
        <div className="journey-player">
          {rebuilding && (
            <p className="journey-rebuild-banner" aria-live="polite">
              Updating route…
            </p>
          )}
          <div className="journey-readout" aria-live="polite">
            <span>{readout.date}</span>
            <span>{readout.place}</span>
            <span className="journey-km">{readout.km.toLocaleString()} km</span>
          </div>
          {fromMs > 0 && toMs > 0 && (
            <p className="journey-range-readout">{formatRangeLabel(fromMs, toMs)}</p>
          )}

          <JourneyMap
            ref={mapUiRef}
            className="journey-map"
            journey={journey}
            basemap={basemap}
            onMap={m => {
              mlMapRef.current = m;
            }}
            onUserPan={() => {
              setFollow(false);
              followRef.current = false;
              setPlaying(false);
              playingRef.current = false;
            }}
            onRouteReady={handleRouteReady}
          />

          <PlayerControls
            playing={playing}
            direction={direction}
            speed={speed}
            follow={follow}
            progress={progress}
            onTogglePlay={() => {
              const reduce =
                typeof window !== 'undefined' &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches;
              if (reduce) {
                const frame = frameAtProgress(journey, progressRef.current);
                const idx =
                  direction === 'forward'
                    ? Math.min(journey.stops.length - 1, frame.stopIndex + 1)
                    : Math.max(0, frame.stopIndex - 1);
                progressRef.current = progressAtStop(journey, idx);
                syncFrameUi(progressRef.current, journey);
                return;
              }
              setPlaying(p => !p);
            }}
            onDirection={setDirection}
            onSpeed={setSpeed}
            onScrub={p => {
              progressRef.current = p;
              syncFrameUi(p, journey);
              setPlaying(false);
            }}
            onPrevStop={() => {
              const frame = frameAtProgress(journey, progressRef.current);
              const idx = Math.max(0, frame.stopIndex - 1);
              progressRef.current = progressAtStop(journey, idx);
              syncFrameUi(progressRef.current, journey);
              setPlaying(false);
            }}
            onNextStop={() => {
              const frame = frameAtProgress(journey, progressRef.current);
              const idx = Math.min(journey.stops.length - 1, frame.stopIndex + 1);
              progressRef.current = progressAtStop(journey, idx);
              syncFrameUi(progressRef.current, journey);
              setPlaying(false);
            }}
            onToggleFollow={() => setFollow(f => !f)}
          />

          <button
            type="button"
            className="btn-primary journey-save-btn"
            onClick={() => {
              clearExportReady();
              setExportError(null);
              setSaveOpen(true);
              void generateVideoPreview();
            }}
          >
            Save Video
          </button>
        </div>
      )}

      <JourneyOptions
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        fromMs={fromMs}
        toMs={toMs}
        fileMinMs={fileMinMs}
        fileMaxMs={fileMaxMs}
        canEditRange={parsedReady}
        hideHomeWork={hideHomeWork}
        onRange={(start, end) => {
          void rerunOptions(start, end, hideHomeWork, videoTitle);
        }}
        onHideHomeWork={hide => {
          setHideHomeWork(hide);
          void rerunOptions(fromMs, toMs, hide, videoTitle);
        }}
        basemap={basemap}
        onBasemap={setBasemap}
        onReplaceFile={() => {
          setOptionsOpen(false);
          fileRef.current?.click();
        }}
        onShowExportHelp={() => {
          setOptionsOpen(false);
          setPlaying(false);
          setScreen('guide');
        }}
        onDelete={async () => {
          if (userId) await deleteJourney(userId);
          setJourney(null);
          rawTextRef.current = null;
          setParsedReady(false);
          setFromMs(0);
          setToMs(0);
          setFileMinMs(0);
          setFileMaxMs(0);
          setScreen('guide');
          setOptionsOpen(false);
        }}
      />

      <SaveVideo
        open={saveOpen}
        onClose={() => {
          if (exporting) return;
          clearExportReady();
          setSaveOpen(false);
          setVideoPreviewUrl(null);
        }}
        title={videoTitle}
        onTitle={setVideoTitle}
        hideHomeWork={hideHomeWork}
        totalKm={journey?.totalKm}
        tripCount={journey?.tripCount}
        fromMs={fromMs}
        toMs={toMs}
        fileMinMs={fileMinMs}
        fileMaxMs={fileMaxMs}
        canEditRange={parsedReady}
        onRange={(start, end) => {
          void rerunOptions(start, end, hideHomeWork, videoTitle);
        }}
        speed={speed}
        onSpeed={setSpeed}
        previewUrl={videoPreviewUrl}
        previewLoading={videoPreviewLoading}
        onStart={runExport}
        exporting={exporting}
        exportPct={exportPct}
        error={exportError}
        onCancel={() => abortExport.current?.abort()}
        exportReady={exportReady}
      />

      <div
        ref={exportMapHost}
        className="journey-export-host"
        aria-hidden="true"
      />
      <div
        ref={previewMapHost}
        className="journey-preview-host"
        aria-hidden="true"
      />
    </main>
  );
}