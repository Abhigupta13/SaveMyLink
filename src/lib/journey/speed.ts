/** Same speed for on-screen replay and the downloaded MP4. 1x plays the route in 60s. */
export const JOURNEY_SPEEDS = [1, 2, 4, 8] as const;
export type JourneySpeed = (typeof JOURNEY_SPEEDS)[number];

export const BASE_PLAY_MS = 60_000;
export const DEFAULT_JOURNEY_SPEED: JourneySpeed = 2;

const ZOOMOUT_SECONDS = 1.5;
const HOLD_SECONDS = 2.5;

export type VideoTiming = {
  speed: JourneySpeed;
  followSeconds: number;
  zoomoutSeconds: number;
  holdSeconds: number;
  totalSeconds: number;
};

export function isJourneySpeed(n: number): n is JourneySpeed {
  return (JOURNEY_SPEEDS as readonly number[]).includes(n);
}

export function videoTimingForSpeed(speed: number): VideoTiming {
  const s: JourneySpeed = isJourneySpeed(speed) ? speed : DEFAULT_JOURNEY_SPEED;
  const followSeconds = Math.min(60, Math.max(8, BASE_PLAY_MS / 1000 / s));
  return {
    speed: s,
    followSeconds,
    zoomoutSeconds: ZOOMOUT_SECONDS,
    holdSeconds: HOLD_SECONDS,
    totalSeconds: followSeconds + ZOOMOUT_SECONDS + HOLD_SECONDS,
  };
}

export function zoomoutProgress(timing: VideoTiming): number {
  return timing.followSeconds / timing.totalSeconds;
}

export function holdProgress(timing: VideoTiming): number {
  return (timing.followSeconds + timing.zoomoutSeconds) / timing.totalSeconds;
}

export function formatVideoLength(timing: VideoTiming): string {
  const sec = Math.round(timing.totalSeconds);
  return `${sec} second${sec === 1 ? '' : 's'}`;
}
