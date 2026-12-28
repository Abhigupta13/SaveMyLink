'use client';

import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import JourneySpeedPicker from '@/components/journey/JourneySpeedPicker';
import type { JourneySpeed } from '@/lib/journey/speed';

type Props = {
  playing: boolean;
  direction: 'forward' | 'backward';
  speed: number;
  follow: boolean;
  progress: number;
  onTogglePlay: () => void;
  onDirection: (d: 'forward' | 'backward') => void;
  onSpeed: (s: JourneySpeed) => void;
  onScrub: (p: number) => void;
  onPrevStop: () => void;
  onNextStop: () => void;
  onToggleFollow: () => void;
};

export default function PlayerControls({
  playing,
  direction,
  speed,
  follow,
  progress,
  onTogglePlay,
  onDirection,
  onSpeed,
  onScrub,
  onPrevStop,
  onNextStop,
  onToggleFollow,
}: Props) {
  return (
    <div className="journey-controls">
      <input
        type="range"
        className="journey-scrub"
        min={0}
        max={1000}
        value={Math.round(progress * 1000)}
        aria-label="Scrub through journey"
        onChange={e => onScrub(Number(e.target.value) / 1000)}
      />

      <div className="journey-transport">
        <button type="button" className="icon-btn" onClick={onPrevStop} aria-label="Previous stop">
          <SkipBack size={20} />
        </button>
        <button
          type="button"
          className={`icon-btn ${direction === 'backward' ? 'active' : ''}`}
          onClick={() => onDirection('backward')}
          aria-label="Play backward"
        >
          <ChevronLeft size={22} />
        </button>
        <button
          type="button"
          className="journey-play"
          onClick={onTogglePlay}
          aria-label={playing ? 'Pause' : 'Play'}
        >
          {playing ? <Pause size={24} /> : <Play size={24} />}
        </button>
        <button
          type="button"
          className={`icon-btn ${direction === 'forward' ? 'active' : ''}`}
          onClick={() => onDirection('forward')}
          aria-label="Play forward"
        >
          <ChevronRight size={22} />
        </button>
        <button type="button" className="icon-btn" onClick={onNextStop} aria-label="Next stop">
          <SkipForward size={20} />
        </button>
      </div>

      <div className="journey-meta-row">
        <JourneySpeedPicker speed={speed} onSpeed={onSpeed} compact />
        <button
          type="button"
          className={`segment ${follow ? 'on' : ''}`}
          style={{ flex: '0 0 auto', padding: '0 14px', height: 44, alignSelf: 'center' }}
          onClick={onToggleFollow}
        >
          {follow ? 'Following' : 'Follow'}
        </button>
      </div>
    </div>
  );
}
