'use client';

import {
  dateInputToEndMs,
  dateInputToStartMs,
  isFullSpan,
  msToDateInput,
} from '@/lib/journey/years';

type Props = {
  fromMs: number;
  toMs: number;
  fileMinMs: number;
  fileMaxMs: number;
  onChange: (fromMs: number, toMs: number) => void;
  disabled?: boolean;
  canEdit: boolean;
};

export default function JourneyRangeFields({
  fromMs,
  toMs,
  fileMinMs,
  fileMaxMs,
  onChange,
  disabled,
  canEdit,
}: Props) {
  const min = fileMinMs ? msToDateInput(fileMinMs) : undefined;
  const max = fileMaxMs ? msToDateInput(fileMaxMs) : undefined;
  const all = isFullSpan(fromMs, toMs, fileMinMs, fileMaxMs);
  const locked = disabled || !canEdit;

  const applyFrom = (iso: string) => {
    const nextFrom = dateInputToStartMs(iso);
    const nextTo = toMs < nextFrom ? dateInputToEndMs(iso) : toMs;
    onChange(nextFrom, nextTo);
  };
  const applyTo = (iso: string) => {
    const nextTo = dateInputToEndMs(iso);
    const nextFrom = fromMs > nextTo ? dateInputToStartMs(iso) : fromMs;
    onChange(nextFrom, nextTo);
  };

  return (
    <div className="journey-range-block">
      <div className="journey-range-head">
        <p className="journey-field-label">Dates</p>
        {!all && canEdit && (
          <button
            type="button"
            className="journey-range-all"
            onClick={() => onChange(fileMinMs, fileMaxMs)}
            disabled={locked}
          >
            All dates
          </button>
        )}
      </div>
      <div className="journey-range">
        <label className="journey-field journey-range-field">
          <span>From</span>
          <input
            type="date"
            name="journeyFrom"
            min={min}
            max={max}
            value={fromMs ? msToDateInput(fromMs) : ''}
            onChange={e => applyFrom(e.target.value)}
            disabled={locked}
          />
        </label>
        <span className="journey-range-arrow" aria-hidden="true">
          →
        </span>
        <label className="journey-field journey-range-field">
          <span>To</span>
          <input
            type="date"
            name="journeyTo"
            min={min}
            max={max}
            value={toMs ? msToDateInput(toMs) : ''}
            onChange={e => applyTo(e.target.value)}
            disabled={locked}
          />
        </label>
      </div>
      <p className="journey-legal">
        {canEdit
          ? 'Replay and the video both use this range. Default is every date in your file.'
          : 'Pick your Timeline file again to change dates.'}
      </p>
    </div>
  );
}
