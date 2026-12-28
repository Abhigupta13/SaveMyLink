'use client';

import {
  formatVideoLength,
  JOURNEY_SPEEDS,
  videoTimingForSpeed,
  type JourneySpeed,
} from '@/lib/journey/speed';

type Props = {
  speed: number;
  onSpeed: (s: JourneySpeed) => void;
  disabled?: boolean;
  compact?: boolean;
};

export default function JourneySpeedPicker({ speed, onSpeed, disabled, compact }: Props) {
  const timing = videoTimingForSpeed(speed);
  return (
    <div className="journey-speed-block">
      <div className="journey-range-head">
        <p className="journey-field-label">{compact ? 'Speed' : 'Watch and download speed'}</p>
      </div>
      <div className="segmented journey-speeds" role="group" aria-label="Playback speed">
        {JOURNEY_SPEEDS.map(s => (
          <button
            key={s}
            type="button"
            className={`segment ${speed === s ? 'on' : ''}`}
            onClick={() => onSpeed(s)}
            disabled={disabled}
          >
            {s}x
          </button>
        ))}
      </div>
      <p className="journey-speed-hint">
        This video will be {formatVideoLength(timing)} at {timing.speed}x
      </p>
    </div>
  );
}
