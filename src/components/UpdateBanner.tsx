'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Download, X } from 'lucide-react';
import { LATEST, updateAvailable, installedCode, dismissKey, publishedApkUrl } from '@/lib/appRelease';
import { installPublishedApk, AppUpdateNative } from '@/lib/native/appUpdate';
import type { PluginListenerHandle } from '@capacitor/core';

type Phase = 'idle' | 'downloading' | 'permission' | 'prompt' | 'error' | 'legacy';

/**
 * Tells someone running the Android app that a newer APK exists, and what is in it.
 *
 * Only ever shows in the native shell. On the web there is nothing to update — the site IS the
 * latest version the moment it loads, which is also why most changes never need this at all: the
 * APK is a remote-URL shell and bundles no web assets, so only native changes (permissions,
 * plugins, the manifest, sign-in) require a reinstall.
 */
export default function UpdateBanner() {
  const [show, setShow] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState('');
  const [hasInstaller, setHasInstaller] = useState(false);
  const progressRef = useRef<PluginListenerHandle | null>(null);

  useEffect(() => {
    let cancelled = false;
    let remove: (() => void) | undefined;

    const check = async () => {
      const { Capacitor } = await import('@capacitor/core');
      if (!Capacitor.isNativePlatform()) return;

      const { App } = await import('@capacitor/app');
      const info = await App.getInfo();
      const code = installedCode(info);
      if (cancelled) return;
      if (code === null || !updateAvailable(code)) {
        setShow(false);
        return;
      }

      try {
        if (localStorage.getItem(dismissKey(LATEST.versionCode)) === '1') {
          setShow(false);
          return;
        }
      } catch {
        // Storage unavailable — asking again is the safe side.
      }

      setHasInstaller(Capacitor.isPluginAvailable('AppUpdate'));
      setShow(true);
    };

    check().catch(() => {});

    (async () => {
      const { Capacitor } = await import('@capacitor/core');
      if (!Capacitor.isNativePlatform()) return;
      const { App } = await import('@capacitor/app');
      const handle = await App.addListener('appStateChange', ({ isActive }) => {
        if (isActive) void check();
      });
      remove = () => { void handle.remove(); };
    })().catch(() => {});

    return () => {
      cancelled = true;
      remove?.();
    };
  }, []);

  useEffect(() => {
    return () => {
      progressRef.current?.remove().catch(() => {});
    };
  }, []);

  if (!show) return null;

  const dismiss = () => {
    try { localStorage.setItem(dismissKey(LATEST.versionCode), '1'); } catch { /* */ }
    setShow(false);
  };

  const apkHref = publishedApkUrl();

  const startUpdate = async () => {
    if (!hasInstaller) {
      setPhase('legacy');
      return;
    }
    setErr('');
    setPhase('downloading');
    setPct(0);
    try {
      await progressRef.current?.remove();
      progressRef.current = await AppUpdateNative.addListener('progress', e => {
        setPct(Math.min(100, Math.max(0, e.percent)));
      });
      const { needPermission } = await installPublishedApk();
      if (needPermission) {
        setPhase('permission');
        return;
      }
      setPhase('prompt');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not start the update.';
      setErr(msg);
      setPhase('error');
    }
  };

  const busy = phase === 'downloading';

  return (
    <section className="update-card" role="status" aria-label={`Version ${LATEST.versionName} is available`}>
      <div className="update-head">
        <span className="update-badge">Update</span>
        <strong className="update-title">Version {LATEST.versionName} is ready</strong>
        <button type="button" className="update-close" onClick={dismiss} aria-label="Not now" disabled={busy}>
          <X size={16} />
        </button>
      </div>

      <ul className="update-notes">
        {LATEST.notes.map(n => <li key={n}>{n}</li>)}
      </ul>

      {phase === 'permission' && (
        <p className="update-hint">
          Turn on <strong>Allow from this source</strong> for ALL you need, then come back and tap Get the update again.
        </p>
      )}
      {phase === 'prompt' && (
        <p className="update-hint">Android will ask you to install — tap Install to replace this app.</p>
      )}
      {phase === 'error' && err && (
        <p className="update-hint" style={{ color: 'var(--danger, #c62828)' }}>{err}</p>
      )}
      {(phase === 'idle' || phase === 'legacy') && (
        <p className="update-hint">
          Android may warn that this file can harm your device — that is normal for apps outside the Play Store.
        </p>
      )}

      <div className="update-actions">
        {hasInstaller && phase !== 'legacy' ? (
          <button
            type="button"
            className="btn-primary update-go"
            onClick={() => void startUpdate()}
            disabled={busy}
          >
            <Download size={16} />
            {busy ? `Downloading ${pct}%` : 'Get the update'}
          </button>
        ) : (
          <a className="btn-primary update-go" href={apkHref}>
            <Download size={16} /> Get the update
          </a>
        )}
        <button type="button" className="btn-ghost update-later" onClick={dismiss} disabled={busy}>
          Not now
        </button>
      </div>

      {(phase === 'error' || phase === 'legacy') && (
        <p className="update-hint" style={{ marginTop: '10px', fontSize: '0.8rem' }}>
          <Link href="/download">Step-by-step install help</Link>
        </p>
      )}
    </section>
  );
}