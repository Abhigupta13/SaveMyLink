'use client';

import { useDialog, dialogProps } from '@/components/ui/useDialog';
import JourneyRangeFields from '@/components/journey/JourneyRangeFields';
import JourneySpeedPicker from '@/components/journey/JourneySpeedPicker';
import type { JourneySpeed } from '@/lib/journey/speed';
import { formatRangeLabel } from '@/lib/journey/years';
import { BLUE_MARBLE_ATTRIBUTION, JOURNEY_DISTANCE_NOTE } from '@/lib/journey/types';

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  onTitle: (t: string) => void;
  hideHomeWork: boolean;
  totalKm?: number;
  tripCount?: number;
  fromMs?: number;
  toMs?: number;
  fileMinMs?: number;
  fileMaxMs?: number;
  canEditRange?: boolean;
  onRange?: (fromMs: number, toMs: number) => void;
  speed: number;
  onSpeed: (s: JourneySpeed) => void;
  previewUrl?: string | null;
  previewLoading?: boolean;
  onStart: () => void;
  exporting: boolean;
  exportPct: number;
  error?: string | null;
  onCancel?: () => void;
  exportReady?: { url: string; filename: string } | null;
};

export default function SaveVideo({
  open,
  onClose,
  title,
  onTitle,
  hideHomeWork,
  totalKm,
  tripCount,
  fromMs,
  toMs,
  fileMinMs,
  fileMaxMs,
  canEditRange,
  onRange,
  speed,
  onSpeed,
  previewUrl,
  previewLoading,
  onStart,
  exporting,
  exportPct,
  error,
  onCancel,
  exportReady,
}: Props) {
  useDialog(open, () => {
    if (!exporting) onClose();
  });
  if (!open) return null;

  return (
    <div
      className={`modal-overlay journey-save-overlay${exporting ? ' journey-save-overlay-busy' : ''}`}
      onClick={exporting ? undefined : onClose}
    >
      <div
        className="modal-content journey-save-modal"
        onClick={e => e.stopPropagation()}
        {...dialogProps}
        aria-label="Save video"
      >
        <div className="modal-header">
          <h2 className="modal-title">Save Video</h2>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            disabled={exporting}
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div className="journey-save-body">
          <div
            className="journey-save-preview-wrap modal-preview-container"
            aria-hidden={!previewUrl && !previewLoading}
          >
            {previewLoading && <p className="journey-legal">Loading preview…</p>}
            {previewUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- data URL still from canvas
              <img src={previewUrl} alt="" className="journey-save-preview" />
            )}
            {!previewLoading && !previewUrl && totalKm != null && (
              <p className="journey-save-preview-fallback">
                {fromMs && toMs ? formatRangeLabel(fromMs, toMs) : 'This range'} —{' '}
                {totalKm.toLocaleString()} km
                {tripCount != null ? `, ${tripCount} trips` : ''}.
              </p>
            )}
          </div>

          <div className="journey-save-panel">
            {fromMs != null && toMs != null && fileMinMs != null && fileMaxMs != null && onRange && (
              <JourneyRangeFields
                fromMs={fromMs}
                toMs={toMs}
                fileMinMs={fileMinMs}
                fileMaxMs={fileMaxMs}
                onChange={onRange}
                disabled={exporting}
                canEdit={!!canEditRange}
              />
            )}

            <JourneySpeedPicker speed={speed} onSpeed={onSpeed} disabled={exporting} />

            <label className="journey-field">
              <span>Title on video</span>
              <input
                type="text"
                name="videoTitle"
                value={title}
                maxLength={60}
                autoComplete="off"
                spellCheck={false}
                onChange={e => onTitle(e.target.value)}
                disabled={exporting}
              />
            </label>

            {!hideHomeWork && (
              <p className="journey-warn" role="status">
                Home and work hiding is off. Check the map before you export.
              </p>
            )}

            <p className="journey-legal">
              Length is calculated from the speed you pick — not a fixed 28 seconds. Vertical, NASA
              Blue Marble, no music. Keep this screen open while we render. Locking your phone can
              stop the export.
            </p>
            <p className="journey-legal journey-credit-preview">
              {JOURNEY_DISTANCE_NOTE}. {BLUE_MARBLE_ATTRIBUTION}.
            </p>

            {exporting && (
              <p className="journey-export-progress" aria-live="polite">
                Rendering… {exportPct}%
              </p>
            )}
            {error && (
              <p className="journey-warn" role="alert">
                {error}
              </p>
            )}

            {exportReady && (
              <div className="journey-export-done" role="status">
                <p className="journey-export-done-msg">Your video is ready.</p>
                <a
                  className="btn-primary journey-export-download"
                  href={exportReady.url}
                  download={exportReady.filename}
                >
                  Download MP4
                </a>
                <p className="journey-legal">
                  If the file did not save, use Download MP4 above (browsers sometimes block
                  automatic downloads after a long render).
                </p>
              </div>
            )}

            <div className="journey-guide-actions">
              {exporting && onCancel && (
                <button type="button" className="btn-secondary" onClick={onCancel}>
                  Cancel export
                </button>
              )}
              {!exportReady && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={onStart}
                  disabled={exporting}
                >
                  {exporting ? `Rendering… ${exportPct}%` : 'Create MP4'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}