import type { CleanOptions } from './clean';
import type { CleanedJourney } from './types';
import type { WorkerIn, WorkerOut } from './parse.worker';
import type { TimelineSpan } from './years';

type Pending = {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  onStage?: (label: string) => void;
};

let worker: Worker | null = null;
let jobId = 0;
const pending = new Map<number, Pending>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./parse.worker.ts', import.meta.url));
    worker.onmessage = (ev: MessageEvent<WorkerOut>) => {
      const msg = ev.data;
      const p = pending.get(msg.id);
      if (!p) return;
      if (msg.type === 'stage') {
        p.onStage?.(msg.label);
        return;
      }
      pending.delete(msg.id);
      if (msg.type === 'error') p.reject(new Error(msg.error));
      else if (msg.type === 'parsed') p.resolve({ minMs: msg.minMs, maxMs: msg.maxMs });
      else if (msg.type === 'built') p.resolve(msg.journey);
    };
    worker.onerror = () => {
      for (const [id, p] of pending) {
        p.reject(new Error('Could not read this file.'));
        pending.delete(id);
      }
    };
  }
  return worker;
}

function run<T>(
  payload: WorkerIn | { type: 'loadFile'; id: number; file: File },
  onStage?: (label: string) => void,
): Promise<T> {
  const id = ++jobId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, onStage });
    getWorker().postMessage({ ...payload, id });
  });
}

export function cancelJourneyWorkerJobs() {
  for (const id of pending.keys()) {
    getWorker().postMessage({ type: 'cancel', id });
    pending.get(id)?.reject(new Error('Cancelled'));
    pending.delete(id);
  }
}

export async function workerLoadFile(file: File, onStage?: (label: string) => void): Promise<TimelineSpan> {
  return run<TimelineSpan>({ type: 'loadFile', id: 0, file }, onStage);
}

export async function workerLoadText(text: string, onStage?: (label: string) => void): Promise<TimelineSpan> {
  return run<TimelineSpan>({ type: 'loadText', id: 0, text }, onStage);
}

export async function workerBuild(
  opts: CleanOptions,
  onStage?: (label: string) => void,
): Promise<CleanedJourney> {
  return run<CleanedJourney>({ type: 'build', id: 0, opts }, onStage);
}

export async function loadAndBuildFromFile(
  file: File,
  makeOpts: (span: TimelineSpan) => CleanOptions,
  onStage?: (label: string) => void,
): Promise<{ span: TimelineSpan; journey: CleanedJourney }> {
  const span = await workerLoadFile(file, onStage);
  const journey = await workerBuild(makeOpts(span), onStage);
  return { span, journey };
}

export async function rebuildFromCache(
  opts: CleanOptions,
  onStage?: (label: string) => void,
): Promise<CleanedJourney> {
  return workerBuild(opts, onStage);
}