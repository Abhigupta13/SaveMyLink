'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import {
  Check, MessageSquareText, RefreshCw, Settings, Smartphone, Trash2,
} from 'lucide-react';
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
import { filterVisibleSms, filterSavedSmsRows, smsListEmptyCopy } from '@/lib/smsInboxFilter';
import { groupSmsByDay } from '@/lib/smsInboxGroup';
import { smsMockEnabled } from '@/lib/smsInboxMock';
import { getContacts } from '@/actions/contact';
import { getSavedSmsIdSet } from '@/lib/smsSavedLocal';
import {
  getDismissedDeviceIds,
  markDeviceDismissed,
  unmarkDeviceDismissed,
  hasUsedSmsSwipe,
  setUsedSmsSwipe,
  migrateLegacySmsInboxLocal,
} from '@/lib/smsInboxLocal';
import { smsSourceKey } from '@/lib/smsSourceKey';
import {
  listSavedSms,
  saveSmsFromInbox,
  deleteSavedSms,
  getSavedSmsSourceKeys,
  type SavedSmsRow,
} from '@/actions/savedSms';
import SmsInboxSwipeRow from '@/components/SmsInboxSwipeRow';
import SmsInboxReadSheet from '@/components/SmsInboxReadSheet';
import SavedSmsDetailSheet from '@/components/SavedSmsDetailSheet';
import SmsSaveReviewSheet, { findContactByPhone } from '@/components/SmsSaveReviewSheet';
import SmsUndoBar from '@/components/SmsUndoBar';
import { initialFor } from '@/lib/avatar';
import { suggestAmountFromSms } from '@/lib/smsParse';
import { useFeedback } from '@/components/ui/Feedback';
import FeatureTabs from '@/components/ui/FeatureTabs';
import type { SmsConvertedKind } from '@/lib/models/SavedSms';

type ContactRow = { _id?: string; name: string; phone?: string; email?: string };
type PermUi = 'loading' | 'needs_access' | 'granted' | 'denied';
type Tab = 'inbox' | 'saved';

type UndoState =
  | { kind: 'save'; savedRecordIds: string[]; deviceIds: string[]; keys: string[] }
  | { kind: 'dismiss'; deviceIds: string[] }
  | null;

function previewBody(body: string) {
  const amt = suggestAmountFromSms(body);
  const short = (body || '').slice(0, 140);
  if (amt == null) return short + ((body || '').length > 140 ? '…' : '');
  const marker = amt.toLocaleString('en-IN');
  return short.replace(marker, `₹${marker}`);
}

function formatRowTime(date: number) {
  const d = new Date(date);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function SmsInboxPage() {
  const { status, data: session } = useSession();
  const search = useSearchParams();
  const { toast } = useFeedback();
  const userId = (session?.user as { id?: string } | undefined)?.id ?? '';
  const mockMode = smsMockEnabled();

  const [tab, setTab] = useState<Tab>(search.get('tab') === 'saved' ? 'saved' : 'inbox');
  const [native, setNative] = useState<boolean | null>(null);
  const [perm, setPerm] = useState<PermUi>('loading');
  const [messages, setMessages] = useState<SmsInboxRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savedRows, setSavedRows] = useState<SavedSmsRow[]>([]);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [legacySavedIds, setLegacySavedIds] = useState<Set<string>>(new Set());
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [sourceKeyMap, setSourceKeyMap] = useState<Map<string, string>>(new Map());
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [askBusy, setAskBusy] = useState(false);
  const [showSwipeHint, setShowSwipeHint] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [listEpoch, setListEpoch] = useState(0);
  const [readInbox, setReadInbox] = useState<SmsInboxRow | null>(null);
  const [detailSaved, setDetailSaved] = useState<SavedSmsRow | null>(null);
  const [convertKind, setConvertKind] = useState<SmsConvertedKind | null>(null);
  const [undo, setUndo] = useState<UndoState>(null);

  useEffect(() => { smsInboxAvailable().then(setNative).catch(() => setNative(false)); }, []);

  const labelFor = useCallback(
    (address: string) => {
      const c = findContactByPhone(contacts, address);
      return c?.name || address || 'Unknown';
    },
    [contacts],
  );

  const refreshSaved = useCallback(async () => {
    const res = await listSavedSms();
    if (res.success) setSavedRows(res.rows);
    const keys = await getSavedSmsSourceKeys();
    if (keys.success) setSavedKeys(new Set(keys.keys));
  }, []);

  const loadInbox = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const rows = await listSmsInbox(120);
      setMessages(rows);
    } catch {
      setMessages([]);
      const msg = 'Could not read SMS on this device. Check app permissions in Settings.';
      setLoadError(msg);
      toast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const applyPermission = useCallback(async () => {
    try {
      const p = await getSmsPermission();
      const norm = normalizeSmsPerm(p);
      if (norm === 'granted') {
        setPerm('granted');
        await loadInbox();
      } else if (norm === 'denied') setPerm('denied');
      else setPerm('needs_access');
    } catch {
      setPerm('needs_access');
    }
  }, [loadInbox]);

  const loadWorkspace = useCallback(async () => {
    try {
      const [savedRes, keys, dismissed, legacy, swiped] = await Promise.all([
        listSavedSms(),
        getSavedSmsSourceKeys(),
        getDismissedDeviceIds(userId),
        getSavedSmsIdSet(),
        hasUsedSmsSwipe(userId),
      ]);
      await migrateLegacySmsInboxLocal(userId);
      if (savedRes.success) setSavedRows(savedRes.rows);
      if (keys.success) setSavedKeys(new Set(keys.keys));
      setDismissedIds(dismissed);
      setLegacySavedIds(legacy);
      setShowSwipeHint(!swiped);
      const contactsRes = await getContacts();
      if (contactsRes.success && contactsRes.contacts) setContacts(contactsRes.contacts as ContactRow[]);
    } catch { /* offline or transient */ }
  }, [userId]);

  useEffect(() => {
    if (status !== 'authenticated' || !userId) return;
    queueMicrotask(() => { void loadWorkspace(); });
  }, [status, userId, loadWorkspace]);

  useEffect(() => {
    if (status !== 'authenticated' || native !== true) return;
    void (async () => {
      try {
        await applyPermission();
      } catch {
        setPerm('needs_access');
      }
    })();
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

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!messages.length) {
        setSourceKeyMap(new Map());
        return;
      }
      const entries = await Promise.all(
        messages.map(async m => [m.id, await smsSourceKey({ address: m.address, body: m.body, date: m.date })] as const),
      );
      if (!cancelled) setSourceKeyMap(new Map(entries));
    })();
    return () => { cancelled = true; };
  }, [messages]);

  const resolveSourceKey = useCallback(
    (m: SmsInboxRow) => sourceKeyMap.get(m.id) ?? null,
    [sourceKeyMap],
  );

  const visibleInbox = useMemo(
    () => filterVisibleSms(messages, {
      savedSourceKeys: savedKeys,
      legacySavedDeviceIds: legacySavedIds,
      dismissedDeviceIds: dismissedIds,
      resolveSourceKey,
      query: q,
      labelFor,
    }),
    [messages, q, savedKeys, legacySavedIds, dismissedIds, resolveSourceKey, labelFor],
  );

  const visibleSaved = useMemo(
    () => filterSavedSmsRows(savedRows, q),
    [savedRows, q],
  );

  const inboxGroups = useMemo(() => groupSmsByDay(visibleInbox), [visibleInbox]);
  const emptyCopy = smsListEmptyCopy(messages.length, visibleInbox.length, loadError);

  const markSwiped = async () => {
    if (!userId) return;
    await setUsedSmsSwipe(userId);
    setShowSwipeHint(false);
  };

  const runSave = async (rows: SmsInboxRow[]) => {
    if (!rows.length) return;
    await markSwiped();
    const res = await saveSmsFromInbox(rows.map(m => ({
      address: m.address,
      senderName: labelFor(m.address || ''),
      body: m.body || '',
      date: m.date,
    })));
    if (!res.success) {
      toast(res.error, 'error');
      return;
    }
    setSavedKeys(prev => new Set([...prev, ...res.keys]));
    await refreshSaved();
    setListEpoch(e => e + 1);
    setReadInbox(null);
    setSelectionMode(false);
    setSelected(new Set());
    setUndo({
      kind: 'save',
      savedRecordIds: res.saved.map(s => s._id),
      deviceIds: rows.map(r => r.id),
      keys: res.keys,
    });
    toast(rows.length > 1 ? `Saved ${rows.length} messages` : 'Saved', 'success');
  };

  const runDismiss = async (rows: SmsInboxRow[]) => {
    if (!userId || !rows.length) return;
    await markSwiped();
    for (const m of rows) await markDeviceDismissed(userId, m.id);
    setDismissedIds(prev => {
      const next = new Set(prev);
      rows.forEach(r => next.add(r.id));
      return next;
    });
    setListEpoch(e => e + 1);
    setReadInbox(null);
    setSelectionMode(false);
    setSelected(new Set());
    setUndo({ kind: 'dismiss', deviceIds: rows.map(r => r.id) });
  };

  const onUndo = async () => {
    if (!undo || !userId) return;
    if (undo.kind === 'save') {
      for (const id of undo.savedRecordIds) await deleteSavedSms(id);
      setSavedKeys(prev => {
        const next = new Set(prev);
        undo.keys.forEach(k => next.delete(k));
        return next;
      });
      await refreshSaved();
    } else {
      for (const id of undo.deviceIds) await unmarkDeviceDismissed(userId, id);
      setDismissedIds(prev => {
        const next = new Set(prev);
        undo.deviceIds.forEach(id => next.delete(id));
        return next;
      });
    }
    setUndo(null);
    setListEpoch(e => e + 1);
  };

  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleSelected = visibleInbox.length > 0 && visibleInbox.every(m => selected.has(m.id));
  const selectAllVisible = () => setSelected(new Set(visibleInbox.map(m => m.id)));
  const clearSelected = () => setSelected(new Set());

  const onAllowSms = async () => {
    setAskBusy(true);
    try {
      const p = await requestSmsPermission();
      const norm = normalizeSmsPerm(p);
      if (norm === 'granted') {
        setPerm('granted');
        await loadInbox();
      } else setPerm(norm === 'denied' ? 'denied' : 'needs_access');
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

  if (status === 'loading' || native === null) {
    return <div className="page narrow sms-page"><p className="sms-hint">Loading…</p></div>;
  }

  if (status === 'unauthenticated') {
    return (
      <div className="page narrow sms-page">
        <h1 className="page-title">Save from SMS</h1>
        <p className="sms-hint">Sign in to save and view messages in your account.</p>
        <Link href="/auth/signin" className="btn primary">Sign in</Link>
      </div>
    );
  }

  const inboxBlockedWeb = native === false && tab === 'inbox';
  const savedCount = savedRows.length;
  const inboxCount = visibleInbox.length;

  return (
    <div className={`page narrow sms-page${selectionMode && tab === 'inbox' ? ' selecting' : ''}`}>
      <div className="sms-page-head">
        <h1 className="page-title" style={{ margin: 0 }}>Save from SMS</h1>
        <button
          type="button"
          className="btn secondary"
          aria-label="Refresh"
          onClick={() => (tab === 'saved' ? refreshSaved() : loadInbox())}
          disabled={loading && tab === 'inbox'}
        >
          <RefreshCw size={18} style={loading && tab === 'inbox' ? { animation: 'spin 0.8s linear infinite' } : undefined} />
        </button>
      </div>

      <FeatureTabs
        ariaLabel="SMS"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'inbox' as const, label: native ? `Inbox (${inboxCount})` : 'Inbox' },
          { id: 'saved' as const, label: `Saved (${savedCount})` },
        ]}
      />

      <div className="sms-toolbar">
        <input className="input" placeholder="Search sender or text" value={q} onChange={e => setQ(e.target.value)} />
        {tab === 'inbox' && native && perm === 'granted' && (
          <button
            type="button"
            className="btn-secondary sms-select-toggle"
            onClick={() => { setSelectionMode(s => !s); setSelected(new Set()); }}
          >
            {selectionMode ? 'Done' : 'Select'}
          </button>
        )}
      </div>

      {mockMode && tab === 'inbox' && (
        <p className="sms-hint">Dev mock: localhost with ?smsMock=1</p>
      )}

      {showSwipeHint && tab === 'inbox' && native && perm === 'granted' && (
        <p className="sms-hint">
          Swipe <strong style={{ color: 'var(--success-color)' }}>right to save</strong> or{' '}
          <strong style={{ color: 'var(--danger-color)' }}>left to remove</strong> from this list.
        </p>
      )}

      {tab === 'saved' && (
        <>
          {visibleSaved.length === 0 ? (
            <p className="sms-hint">Saved messages from SMS appear here. On Android, swipe right in Inbox to save.</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {visibleSaved.map(row => {
                const label = row.senderName || row.address || 'Unknown';
                const amt = suggestAmountFromSms(row.body);
                return (
                  <li key={row._id} style={{ marginBottom: 8 }}>
                    <button type="button" className="sms-row-card" onClick={() => setDetailSaved(row)}>
                      <span className="sms-row-avatar">{initialFor(label, row.address)}</span>
                      <span className="sms-row-main">
                        <span className="sms-row-top">
                          <span className="sms-row-name">{label}</span>
                          <span className="sms-row-time">{formatRowTime(new Date(row.receivedAt).getTime())}</span>
                        </span>
                        <span className="sms-row-preview">
                          {amt != null && <strong>₹{amt.toLocaleString('en-IN')} · </strong>}
                          {(row.body || '').slice(0, 120)}{(row.body || '').length > 120 ? '…' : ''}
                        </span>
                        {row.convertedTo && (
                          <span style={{ fontSize: '0.75rem', color: 'var(--accent-color)', marginTop: 4, display: 'block' }}>
                            Converted to {row.convertedTo.kind}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {tab === 'inbox' && inboxBlockedWeb && (
        <div className="sms-web-inbox-card">
          <p>Classic SMS can only be read in the Android app. Your <strong>Saved</strong> list is available here on the web.</p>
          <Link href="/download" className="btn primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Smartphone size={18} /> Get the Android app
          </Link>
          <p style={{ marginTop: 14, fontSize: '0.82rem' }}>
            Local dev: <code>?smsMock=1</code> on this URL.
          </p>
        </div>
      )}

      {tab === 'inbox' && native && perm === 'loading' && <p className="sms-hint">Checking SMS access…</p>}

      {tab === 'inbox' && native && perm === 'needs_access' && (
        <div className="sms-perm-card">
          <p>Allow SMS access to list text messages on this phone. Nothing is stored in your account until you save.</p>
          <button type="button" className="btn primary" onClick={onAllowSms} disabled={askBusy}>
            {askBusy ? 'Waiting…' : 'Allow SMS access'}
          </button>
          <Link href="/capture" className="btn secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
            <MessageSquareText size={16} /> Share a message instead
          </Link>
        </div>
      )}

      {tab === 'inbox' && native && perm === 'denied' && (
        <div className="sms-perm-card">
          <p>SMS access is off. Open app settings and turn on SMS. On some phones, enable <strong>Allow restricted settings</strong> first for sideloaded APKs.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="btn primary" onClick={() => openSmsAppSettings().catch(() => toast('Could not open settings', 'error'))}>
              <Settings size={16} /> Open app settings
            </button>
            <button type="button" className="btn secondary" onClick={onAllowSms} disabled={askBusy}>Try again</button>
          </div>
        </div>
      )}

      {tab === 'inbox' && native && perm === 'granted' && (
        <>
          {emptyCopy && !loading ? (
            <p className="sms-hint">{emptyCopy}</p>
          ) : (
            inboxGroups.map(group => (
              <section key={group.label}>
                <h3 className="sms-day-label">{group.label}</h3>
                <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {group.items.map(m => {
                    const label = labelFor(m.address || '');
                    const amt = suggestAmountFromSms(m.body || '');
                    const picked = selected.has(m.id);
                    return (
                      <li key={`${m.id}-${listEpoch}`}>
                        <SmsInboxSwipeRow
                          selectionMode={selectionMode}
                          disabled={!!convertKind || !!readInbox}
                          onTap={() => { if (selectionMode) toggleSelect(m.id); else setReadInbox(m); }}
                          onLongPress={() => {
                            setSelectionMode(true);
                            setSelected(prev => new Set(prev).add(m.id));
                          }}
                          onSave={() => { void runSave([m]); }}
                          onDismiss={() => { void runDismiss([m]); }}
                        >
                          <SmsInboxRowCard
                            m={m}
                            label={label}
                            amt={amt}
                            selectionMode={selectionMode}
                            picked={picked}
                          />
                        </SmsInboxSwipeRow>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </>
      )}

      {selectionMode && tab === 'inbox' && (
        <div className="sms-select-bar" role="toolbar" aria-label="Selected messages">
          <div className="sms-select-bar-meta">
            <span className="sms-select-count">
              {selected.size === 0 ? 'Select messages' : `${selected.size} selected`}
            </span>
            {allVisibleSelected ? (
              <button type="button" className="sms-select-meta-btn" onClick={clearSelected}>
                Clear
              </button>
            ) : (
              <button
                type="button"
                className="sms-select-meta-btn"
                onClick={selectAllVisible}
                disabled={visibleInbox.length === 0}
              >
                Select all
              </button>
            )}
          </div>
          <div className="sms-select-bar-actions">
            <button
              type="button"
              className="sms-select-action save"
              disabled={selected.size === 0}
              onClick={() => {
                const rows = messages.filter(m => selected.has(m.id));
                void runSave(rows);
              }}
            >
              <Check size={18} strokeWidth={2.5} />
              Save
            </button>
            <button
              type="button"
              className="sms-select-action remove"
              disabled={selected.size === 0}
              onClick={() => {
                const rows = messages.filter(m => selected.has(m.id));
                void runDismiss(rows);
              }}
            >
              <Trash2 size={18} strokeWidth={2.5} />
              Remove
            </button>
          </div>
        </div>
      )}

      {undo && (
        <SmsUndoBar
          message={undo.kind === 'save' ? 'Saved to your account' : 'Removed from list'}
          onUndo={() => { void onUndo(); }}
          onDone={() => setUndo(null)}
        />
      )}

      {readInbox && (
        <SmsInboxReadSheet
          message={readInbox}
          senderLabel={labelFor(readInbox.address || '')}
          onClose={() => setReadInbox(null)}
          onSave={() => { void runSave([readInbox]); }}
          onRemove={() => { void runDismiss([readInbox]); }}
        />
      )}

      {detailSaved && !convertKind && (
        <SavedSmsDetailSheet
          row={detailSaved}
          onClose={() => setDetailSaved(null)}
          onUpdated={async () => {
            const res = await listSavedSms();
            if (!res.success) return;
            setSavedRows(res.rows);
            setDetailSaved(cur => res.rows.find(x => x._id === cur?._id) || cur);
          }}
          onConvert={kind => setConvertKind(kind)}
          onDeleted={() => { setDetailSaved(null); void refreshSaved(); }}
        />
      )}

      {detailSaved && convertKind && (
        <SmsSaveReviewSheet
          savedSmsId={detailSaved._id}
          message={{ body: detailSaved.body, address: detailSaved.address, receivedAt: detailSaved.receivedAt }}
          saveAs={convertKind}
          senderLabel={detailSaved.senderName || detailSaved.address}
          contact={findContactByPhone(contacts, detailSaved.address || '')}
          onCancel={() => setConvertKind(null)}
          onDone={async () => {
            setConvertKind(null);
            const res = await listSavedSms();
            if (res.success) {
              setSavedRows(res.rows);
              setDetailSaved(res.rows.find(r => r._id === detailSaved._id) || detailSaved);
            }
          }}
        />
      )}
    </div>
  );
}

function SmsInboxRowCard({
  m, label, amt, selectionMode, picked,
}: {
  m: SmsInboxRow;
  label: string;
  amt: number | null;
  selectionMode: boolean;
  picked: boolean;
}) {
  return (
    <div
      className={`sms-row-card sms-inbox-card${selectionMode && picked ? ' select-on' : ''}`}
      aria-selected={selectionMode ? picked : undefined}
    >
      <span className="sms-row-avatar">{initialFor(label, m.address)}</span>
      <span className="sms-row-main">
        <span className="sms-row-top">
          <span className="sms-row-name">{label}</span>
          <span className="sms-row-time">{formatRowTime(m.date)}</span>
        </span>
        <span className="sms-row-preview">
          {amt != null && <strong>₹{amt.toLocaleString('en-IN')} · </strong>}
          {previewBody(m.body || '')}
        </span>
      </span>
      {selectionMode && (
        <span className={`sms-row-check${picked ? ' on' : ''}`} aria-hidden="true">
          {picked ? <Check size={12} strokeWidth={3} /> : null}
        </span>
      )}
    </div>
  );
}