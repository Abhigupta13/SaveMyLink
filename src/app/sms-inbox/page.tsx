'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { MessageSquareText, RefreshCw, Settings, Smartphone, StickyNote, CheckSquare, Wallet } from 'lucide-react';
import {
  getSmsPermission,
  listSmsInbox,
  listenForNewSms,
  normalizeSmsPerm,
  openSmsAppSettings,
  requestSmsPermission,
  smsInboxAvailable,
  type SmsInboxRow,
} from '@/lib/native/smsInbox';
import { filterVisibleSms, smsListEmptyCopy } from '@/lib/smsInboxFilter';
import { smsMockEnabled } from '@/lib/smsInboxMock';
import { getContacts } from '@/actions/contact';
import { getSavedSmsIdSet, type SmsSavedKind } from '@/lib/smsSavedLocal';
import SmsSaveReviewSheet, { findContactByPhone } from '@/components/SmsSaveReviewSheet';
import { formatDay } from '@/lib/time';
import { useFeedback } from '@/components/ui/Feedback';
import { useUser } from '@/components/UserContext';

type ContactRow = { _id?: string; name: string; phone?: string; email?: string };

type PermUi = 'loading' | 'needs_access' | 'granted' | 'denied';

export default function SmsInboxPage() {
  const { status } = useSession();
  const { toast } = useFeedback();
  const { isFeatureOff } = useUser();
  const expensesOff = isFeatureOff('expenses');
  const mockMode = smsMockEnabled();

  const [native, setNative] = useState<boolean | null>(null);
  const [perm, setPerm] = useState<PermUi>('loading');
  const [messages, setMessages] = useState<SmsInboxRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [hideSaved, setHideSaved] = useState(true);
  const [askBusy, setAskBusy] = useState(false);

  const [reviewQueue, setReviewQueue] = useState<SmsInboxRow[]>([]);
  const [reviewKind, setReviewKind] = useState<SmsSavedKind | null>(null);
  const [reviewIndex, setReviewIndex] = useState(0);

  useEffect(() => {
    smsInboxAvailable().then(setNative).catch(() => setNative(false));
  }, []);

  const refreshSaved = useCallback(async () => {
    setSavedIds(await getSavedSmsIdSet());
  }, []);

  const loadInbox = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const rows = await listSmsInbox(120);
      setMessages(rows);
      await refreshSaved();
    } catch {
      setMessages([]);
      const msg = 'Could not read SMS on this device. Check app permissions in Settings.';
      setLoadError(msg);
      toast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [refreshSaved, toast]);

  const applyPermission = useCallback(async () => {
    try {
      const p = await getSmsPermission();
      const norm = normalizeSmsPerm(p);
      if (norm === 'granted') {
        setPerm('granted');
        await loadInbox();
      } else if (norm === 'denied') {
        setPerm('denied');
      } else {
        setPerm('needs_access');
      }
    } catch {
      setPerm('needs_access');
    }
  }, [loadInbox]);

  useEffect(() => {
    if (status !== 'authenticated' || native !== true) return;
    setPerm('loading');
    applyPermission().catch(() => setPerm('needs_access'));
    getContacts().then(r => {
      if (r.success && r.contacts) setContacts(r.contacts as ContactRow[]);
    }).catch(() => {});
  }, [status, native, applyPermission]);

  useEffect(() => {
    if (status !== 'authenticated' || native !== true) return;
    let remove: (() => void) | undefined;
    (async () => {
      const { App } = await import('@capacitor/app');
      const handle = await App.addListener('appStateChange', ({ isActive }) => {
        if (isActive) applyPermission().catch(() => {});
      });
      remove = () => { handle.remove().catch(() => {}); };
    })().catch(() => {});
    return () => { remove?.(); };
  }, [status, native, applyPermission]);

  useEffect(() => {
    if (perm !== 'granted') return;
    let stop: (() => void) | undefined;
    listenForNewSms(() => { loadInbox().catch(() => {}); })
      .then(dispose => { stop = dispose; })
      .catch(() => {});
    return () => { stop?.(); };
  }, [perm, loadInbox]);

  const onAllowSms = async () => {
    setAskBusy(true);
    try {
      const p = await requestSmsPermission();
      const norm = normalizeSmsPerm(p);
      if (norm === 'granted') {
        setPerm('granted');
        await loadInbox();
      } else {
        setPerm(norm === 'denied' ? 'denied' : 'needs_access');
      }
    } catch (err) {
      setPerm('denied');
      const detail = err instanceof Error ? err.message : '';
      toast(
        detail.includes('PermissionCallback') || detail.includes('not implemented')
          ? 'This app build is too old for Save from SMS. Install the latest APK from Download, then try again.'
          : 'Could not open the SMS permission prompt. Tap Open app settings below and allow SMS.',
        'error',
      );
    } finally {
      setAskBusy(false);
    }
  };

  const onOpenSettings = async () => {
    try {
      await openSmsAppSettings();
    } catch {
      toast('Could not open app settings', 'error');
    }
  };

  const labelFor = useCallback(
    (address: string) => {
      const c = findContactByPhone(contacts, address);
      return c?.name || address || 'Unknown';
    },
    [contacts],
  );

  const visible = useMemo(
    () => filterVisibleSms(messages, { hideSaved, savedIds, query: q, labelFor }),
    [messages, q, hideSaved, savedIds, labelFor],
  );

  const emptyCopy = smsListEmptyCopy(messages.length, visible.length, loadError);

  const toggle = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startSave = (kind: SmsSavedKind) => {
    if (kind === 'expense' && expensesOff) return;
    const queue = messages.filter(m => selected.has(m.id));
    if (!queue.length) return;
    setReviewKind(kind);
    setReviewQueue(queue);
    setReviewIndex(0);
  };

  const activeReview = reviewKind && reviewQueue.length ? reviewQueue[reviewIndex] : null;

  if (native === null || status === 'loading') {
    return <div className="page narrow"><p style={{ color: 'var(--text-secondary)' }}>Loading…</p></div>;
  }

  if (native === false) {
    return (
      <div className="page narrow">
        <h1 className="page-title">Save from SMS</h1>
        <p style={{ lineHeight: 1.65, color: 'var(--text-secondary)', marginBottom: 16 }}>
          Classic SMS can only be read inside the Android app. The website cannot access your messages.
        </p>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 16 }}>
          On localhost, add <code>?smsMock=1</code> to this URL to walk through the screen with sample messages.
        </p>
        <Link href="/download" className="btn primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Smartphone size={18} /> Get the Android app
        </Link>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return (
      <div className="page narrow">
        <h1 className="page-title">Save from SMS</h1>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>Sign in to save messages into your vault.</p>
        <Link href="/auth/signin" className="btn primary">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="page narrow">
      <h1 className="page-title">Save from SMS</h1>
      <p style={{ fontSize: '0.88rem', lineHeight: 1.65, color: 'var(--text-secondary)', marginBottom: 14 }}>
        Pick classic SMS on this phone. Chat (RCS) in Google Messages does not appear here. Nothing is uploaded until you save.
      </p>

      {mockMode && (
        <p style={{ fontSize: '0.8rem', color: 'var(--accent-color)', marginBottom: 12 }}>
          Dev mock: sample inbox only on localhost with ?smsMock=1.
        </p>
      )}

      {perm === 'loading' && (
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Checking SMS access…</p>
      )}

      {perm === 'needs_access' && (
        <div
          style={{
            padding: '14px 16px', borderRadius: '14px', marginBottom: 16,
            background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)',
          }}
        >
          <p style={{ margin: '0 0 12px', fontSize: '0.88rem', lineHeight: 1.6 }}>
            To list text messages on this phone, allow SMS access. Nothing is sent to the server until you pick messages and save them.
          </p>
          <button
            type="button"
            className="btn primary"
            onClick={() => onAllowSms()}
            disabled={askBusy}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 10 }}
          >
            {askBusy ? 'Waiting…' : 'Allow SMS access'}
          </button>
          <p style={{ margin: 0, fontSize: '0.8rem', lineHeight: 1.55, color: 'var(--text-secondary)' }}>
            Or share one message from Google Messages into ALL you need instead.
          </p>
          <Link href="/capture" className="btn secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
            <MessageSquareText size={16} /> Share a message instead
          </Link>
        </div>
      )}

      {perm === 'denied' && (
        <div
          style={{
            padding: '14px 16px', borderRadius: '14px', marginBottom: 16,
            background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)',
          }}
        >
          <p style={{ margin: '0 0 10px', fontSize: '0.88rem', lineHeight: 1.6 }}>
            SMS access is off. Tap below to open this app in Android settings and turn on SMS. On some phones (including OnePlus), if you installed the APK from the website, open the three-dot menu → <strong>Allow restricted settings</strong>, then allow SMS.
          </p>
          <p style={{ margin: '0 0 12px', fontSize: '0.8rem', lineHeight: 1.55, color: 'var(--text-secondary)' }}>
            When you return here, the inbox will refresh automatically.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="btn primary" onClick={() => onOpenSettings()} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Settings size={16} /> Open app settings
            </button>
            <button type="button" className="btn secondary" onClick={() => onAllowSms()} disabled={askBusy}>
              Try again
            </button>
            <Link href="/capture" className="btn secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <MessageSquareText size={16} /> Share a message instead
            </Link>
          </div>
        </div>
      )}

      {perm === 'granted' && (
        <>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
            <input
              className="input"
              placeholder="Search sender or text"
              value={q}
              onChange={e => setQ(e.target.value)}
              style={{ flex: '1 1 180px' }}
            />
            <button type="button" className="btn secondary" onClick={() => loadInbox()} disabled={loading} aria-label="Refresh">
              <RefreshCw size={18} style={loading ? { animation: 'spin 0.8s linear infinite' } : undefined} />
            </button>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', marginBottom: 14, color: 'var(--text-secondary)' }}>
            <input type="checkbox" checked={hideSaved} onChange={e => setHideSaved(e.target.checked)} />
            Hide messages already saved
          </label>

          {selected.size > 0 && (
            <div
              style={{
                display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14, padding: '12px',
                borderRadius: '14px', background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)',
              }}
            >
              <span style={{ fontSize: '0.85rem', fontWeight: 700, alignSelf: 'center' }}>{selected.size} selected</span>
              <button type="button" className="btn secondary" onClick={() => startSave('note')}>
                <StickyNote size={16} /> Note
              </button>
              <button type="button" className="btn secondary" onClick={() => startSave('task')}>
                <CheckSquare size={16} /> Task
              </button>
              {!expensesOff && (
                <button type="button" className="btn secondary" onClick={() => startSave('expense')}>
                  <Wallet size={16} /> Expense
                </button>
              )}
              <button type="button" className="btn ghost" onClick={() => setSelected(new Set())}>Clear</button>
            </div>
          )}

          {emptyCopy && !loading ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{emptyCopy}</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {visible.map(m => {
                const label = labelFor(m.address || '');
                const checked = selected.has(m.id);
                return (
                  <li key={m.id}>
                    <label
                      style={{
                        display: 'flex', gap: 12, padding: '12px 14px', borderRadius: '14px', cursor: 'pointer',
                        background: checked ? 'var(--bg-tertiary)' : 'transparent',
                        border: `1px solid ${checked ? 'var(--accent-color)' : 'var(--border-color)'}`,
                      }}
                    >
                      <input type="checkbox" checked={checked} onChange={() => toggle(m.id)} style={{ marginTop: 4 }} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                          <strong style={{ fontSize: '0.92rem' }}>{label}</strong>
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                            {formatDay(new Date(m.date).toISOString())}
                          </span>
                        </span>
                        <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {(m.body || '').slice(0, 160)}{(m.body || '').length > 160 ? '…' : ''}
                        </span>
                        {savedIds.has(m.id) && (
                          <span style={{ fontSize: '0.75rem', color: 'var(--accent-color)', marginTop: 4, display: 'block' }}>Saved</span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {activeReview && reviewKind && (
        <SmsSaveReviewSheet
          message={activeReview}
          saveAs={reviewKind}
          senderLabel={labelFor(activeReview.address || '')}
          contact={findContactByPhone(contacts, activeReview.address || '')}
          queueIndex={reviewIndex}
          queueTotal={reviewQueue.length}
          onCancel={() => {
            setReviewQueue([]);
            setReviewKind(null);
            setReviewIndex(0);
          }}
          onDone={async () => {
            if (reviewIndex + 1 < reviewQueue.length) {
              setReviewIndex(i => i + 1);
            } else {
              setReviewQueue([]);
              setReviewKind(null);
              setReviewIndex(0);
              setSelected(new Set());
              await refreshSaved();
              await loadInbox();
            }
          }}
        />
      )}
    </div>
  );
}