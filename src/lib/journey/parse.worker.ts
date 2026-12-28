import { buildJourney, type CleanOptions } from './clean';
import { parseTimelineJson } from './parse';
import type { ParsedTimeline } from './parse';
import type { CleanedJourney } from './types';
import { spanInTimeline } from './years';

export type WorkerIn =
  | { type: 'loadText'; id: number; text: string }
  | { type: 'build'; id: number; opts: CleanOptions }
  | { type: 'cancel'; id: number };

export type WorkerOut =
  | { type: 'stage'; id: number; label: string }
  | { type: 'parsed'; id: number; minMs: number; maxMs: number }
  | { type: 'built'; id: number; journey: CleanedJourney }
  | { type: 'error'; id: number; error: string };

let cached: ParsedTimeline | null = null;

async function readZipText(file: File): Promise<string> {
  const { unzipSync } = await import('fflate');
  const buf = new Uint8Array(await file.arrayBuffer());
  const entries = unzipSync(buf);
  const key =
    Object.keys(entries).find(k => /timeline\.json$/i.test(k)) ??
    Object.keys(entries).find(k => /location-history\.json$/i.test(k)) ??
    Object.keys(entries).find(k => k.toLowerCase().endsWith('.json'));
  if (!key) throw new Error('No Timeline JSON inside this ZIP.');
  return new TextDecoder('utf-8').decode(entries[key]);
}

async function fileToText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.zip') || file.type === 'application/zip') return readZipText(file);
  return file.text();
}

self.onmessage = async (ev: MessageEvent<WorkerIn | { type: 'loadFile'; id: number; file: File }>) => {
  const msg = ev.data;
  if (msg.type === 'cancel') return;

  if (msg.type === 'loadFile') {
    const { id, file } = msg;
    try {
      postMessage({ type: 'stage', id, label: 'Reading file…' } satisfies WorkerOut);
      const text = await fileToText(file);
      postMessage({ type: 'stage', id, label: 'Finding trips…' } satisfies WorkerOut);
      cached = parseTimelineJson(text);
      const span = spanInTimeline(cached);
      postMessage({ type: 'parsed', id, minMs: span.minMs, maxMs: span.maxMs } satisfies WorkerOut);
    } catch (e) {
      cached = null;
      postMessage({
        type: 'error',
        id,
        error: e instanceof Error ? e.message : 'Could not read this file.',
      } satisfies WorkerOut);
    }
    return;
  }

  if (msg.type === 'loadText') {
    const { id, text } = msg;
    try {
      postMessage({ type: 'stage', id, label: 'Finding trips…' } satisfies WorkerOut);
      cached = parseTimelineJson(text);
      const span = spanInTimeline(cached);
      postMessage({
        type: 'parsed',
        id,
        minMs: span.minMs,
        maxMs: span.maxMs,
      } satisfies WorkerOut);
    } catch (e) {
      cached = null;
      postMessage({
        type: 'error',
        id,
        error: e instanceof Error ? e.message : 'Could not read this file.',
      } satisfies WorkerOut);
    }
    return;
  }

  if (msg.type === 'build') {
    const { id, opts } = msg;
    try {
      if (!cached) throw new Error('Load a Timeline file first.');
      postMessage({ type: 'stage', id, label: 'Preparing route…' } satisfies WorkerOut);
      const journey = buildJourney(cached, opts);
      postMessage({ type: 'built', id, journey } satisfies WorkerOut);
    } catch (e) {
      postMessage({
        type: 'error',
        id,
        error: e instanceof Error ? e.message : 'Could not build this journey.',
      } satisfies WorkerOut);
    }
  }
};

export {};