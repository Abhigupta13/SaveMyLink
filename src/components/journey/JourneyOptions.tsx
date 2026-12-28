'use client';

import { BookOpen, ChevronRight, FileUp, Trash2 } from 'lucide-react';
import { useDialog, dialogProps } from '@/components/ui/useDialog';
import JourneyRangeFields from '@/components/journey/JourneyRangeFields';

type Props = {
  open: boolean;
  onClose: () => void;
  fromMs: number;
  toMs: number;
  fileMinMs: number;
  fileMaxMs: number;
  canEditRange: boolean;
  hideHomeWork: boolean;
  onRange: (fromMs: number, toMs: number) => void;
  onHideHomeWork: (v: boolean) => void;
  basemap: 'satellite' | 'street';
  onBasemap: (b: 'satellite' | 'street') => void;
  onReplaceFile: () => void;
  onShowExportHelp: () => void;
  onDelete: () => void;
};

export default function JourneyOptions({
  open,
  onClose,
  fromMs,
  toMs,
  fileMinMs,
  fileMaxMs,
  canEditRange,
  hideHomeWork,
  onRange,
  onHideHomeWork,
  basemap,
  onBasemap,
  onReplaceFile,
  onShowExportHelp,
  onDelete,
}: Props) {
  useDialog(open, onClose);
  if (!open) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content journey-options"
        onClick={e => e.stopPropagation()}
        {...dialogProps}
        aria-label="Journey options"
      >
        <div className="modal-header">
          <h2 className="modal-title">Options</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <JourneyRangeFields
          fromMs={fromMs}
          toMs={toMs}
          fileMinMs={fileMinMs}
          fileMaxMs={fileMaxMs}
          onChange={onRange}
          canEdit={canEditRange}
        />

        <label className="journey-check">
          <input
            type="checkbox"
            checked={hideHomeWork}
            onChange={e => onHideHomeWork(e.target.checked)}
          />
          Hide home and work areas
        </label>

        <p className="journey-field-label">Map</p>
        <div className="segmented journey-options-map">
          <button
            type="button"
            className={`segment ${basemap === 'satellite' ? 'on' : ''}`}
            onClick={() => onBasemap('satellite')}
          >
            Satellite
          </button>
          <button
            type="button"
            className={`segment ${basemap === 'street' ? 'on' : ''}`}
            onClick={() => onBasemap('street')}
          >
            Street
          </button>
        </div>

        <p className="journey-legal">
          Map tiles load from the internet while you replay or export. The provider sees which map areas you load, not your Timeline file.
        </p>

        <section className="journey-options-data">
          <h3 className="set-label">Timeline file</h3>
          <div className="set-card">
            <button type="button" className="set-row" onClick={onShowExportHelp}>
              <span className="row-icon" aria-hidden="true">
                <BookOpen size={18} strokeWidth={2.2} />
              </span>
              <span className="set-row-text">
                <span className="set-row-title">How to export Timeline</span>
                <span className="set-row-sub">Web, Android, and iPhone steps</span>
              </span>
              <ChevronRight className="set-row-go" size={18} />
            </button>
            <button type="button" className="set-row" onClick={onReplaceFile}>
              <span className="row-icon" aria-hidden="true">
                <FileUp size={18} strokeWidth={2.2} />
              </span>
              <span className="set-row-text">
                <span className="set-row-title">Replace Timeline file</span>
                <span className="set-row-sub">Pick a new JSON or ZIP export</span>
              </span>
              <ChevronRight className="set-row-go" size={18} />
            </button>
          </div>
          <div className="set-card danger" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="set-row"
              onClick={() => {
                if (window.confirm('Delete this journey from this device?')) onDelete();
              }}
            >
              <span className="row-icon" aria-hidden="true">
                <Trash2 size={18} strokeWidth={2.2} />
              </span>
              <span className="set-row-text">
                <span className="set-row-title">Delete from this device</span>
                <span className="set-row-sub">Remove the saved route on this phone or browser</span>
              </span>
              <ChevronRight className="set-row-go" size={18} />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
