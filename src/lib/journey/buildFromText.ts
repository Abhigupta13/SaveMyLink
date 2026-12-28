import { buildJourney, type CleanOptions } from './clean';
import { parseTimelineJson } from './parse';
import { workerLoadText, rebuildFromCache } from './journeyWorkerClient';
import type { CleanedJourney } from './types';

const WORKER_BYTES = 350_000;

/** Prefer worker + cached parse when available. */
export async function buildJourneyFromText(
  text: string,
  opts: CleanOptions,
  onStage?: (label: string) => void,
): Promise<CleanedJourney> {
  if (text.length >= WORKER_BYTES && typeof Worker !== 'undefined') {
    await workerLoadText(text, onStage);
    return rebuildFromCache(opts, onStage);
  }
  const parsed = parseTimelineJson(text);
  return buildJourney(parsed, opts);
}