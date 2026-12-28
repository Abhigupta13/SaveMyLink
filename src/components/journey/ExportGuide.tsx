'use client';

import { useState } from 'react';

type Props = {
  onPickFile: () => void;
  onSample: () => void;
  onBackToPlayer?: () => void;
  busy?: boolean;
};

export default function ExportGuide({ onPickFile, onSample, onBackToPlayer, busy }: Props) {
  const [tab, setTab] = useState<'web' | 'android' | 'iphone'>('web');

  return (
    <div className="journey-guide">
      <p className="page-subtitle" style={{ marginBottom: 16 }}>
        Works in the browser and in the Android app. Export your Google Timeline once, then choose the JSON or ZIP here.
        The file is read on this device only — we never upload it to our server.
      </p>

      <div className="segmented" role="tablist" aria-label="Export instructions">
        <button
          type="button"
          className={`segment ${tab === 'web' ? 'on' : ''}`}
          role="tab"
          aria-selected={tab === 'web'}
          onClick={() => setTab('web')}
        >
          Web
        </button>
        <button
          type="button"
          className={`segment ${tab === 'android' ? 'on' : ''}`}
          role="tab"
          aria-selected={tab === 'android'}
          onClick={() => setTab('android')}
        >
          Android
        </button>
        <button
          type="button"
          className={`segment ${tab === 'iphone' ? 'on' : ''}`}
          role="tab"
          aria-selected={tab === 'iphone'}
          onClick={() => setTab('iphone')}
        >
          iPhone
        </button>
      </div>

      <ol className="journey-steps">
        {tab === 'web' ? (
          <>
            <li>
              Open{' '}
              <a href="https://takeout.google.com" target="_blank" rel="noopener noreferrer">
                Google Takeout
              </a>{' '}
              and sign in with the account that has Timeline.
            </li>
            <li>
              Create an export that includes <strong>Location History</strong> or{' '}
              <strong>Google Maps (Timeline)</strong> (JSON). Download the ZIP when Google emails you.
            </li>
            <li>
              Unzip if needed, then use <strong>Choose Timeline File</strong> below (
              <code>Timeline.json</code> or the whole ZIP).
            </li>
          </>
        ) : tab === 'android' ? (
          <>
            <li>Open <strong>Settings</strong> → <strong>Location</strong> → <strong>Location services</strong> → <strong>Timeline</strong>.</li>
            <li>Tap <strong>Export Timeline data</strong> and save <code>Timeline.json</code>.</li>
            <li>Transfer to this computer if you are on the web, or choose the file right here in the app.</li>
          </>
        ) : (
          <>
            <li>Open <strong>Google Maps</strong> → profile photo → <strong>Settings</strong>.</li>
            <li>Go to <strong>Personal content</strong> (or Location &amp; privacy) → <strong>Export Timeline data</strong>.</li>
            <li>Save the file, then choose it here (AirDrop or cloud to a laptop is fine for the website).</li>
          </>
        )}
      </ol>

      {onBackToPlayer && (
        <button type="button" className="subtle-link journey-back-player" onClick={onBackToPlayer}>
          ← Back to your journey
        </button>
      )}

      <div className="journey-guide-actions">
        <button type="button" className="btn-primary" onClick={onPickFile} disabled={busy}>
          {busy ? 'Reading…' : 'Choose Timeline File'}
        </button>
        <button type="button" className="btn-secondary" onClick={onSample} disabled={busy}>
          Try a Sample
        </button>
      </div>
    </div>
  );
}