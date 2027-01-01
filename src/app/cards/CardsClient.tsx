'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { Camera, Copy, Eye, EyeOff, Image as ImageIcon, Pencil, Plus, Trash2, X } from 'lucide-react';
import { createCard, deleteCard, getCardsWorkspace, updateCard } from '@/actions/card';
import { hintFor } from '@/lib/nav';
import { AppCacheNs, invalidateCardsCache, invalidateSearchCache } from '@/lib/appDataCache';
import { runStaleQuery } from '@/lib/runStaleQuery';
import {
  CARD_TYPES, CARD_TYPE_META, CUSTOM_MAX, blankFields, displayValue, fieldsForForm, formatExpiryInput, listHint, maskedValue,
  primaryField, primaryKey, type CardField, type CardType,
} from '@/lib/cardFields';
import { BANK_NAMES } from '@/lib/cardFace';
import { mergeCardScans, readCardText, scanHasDetails, type CardScan } from '@/lib/cardScan';
import CardFace from '@/components/CardFace';
import { useFeedback } from '@/components/ui/Feedback';
import Loading from '@/components/ui/Loading';
import LoadError from '@/components/ui/LoadError';
import { useUser } from '@/components/UserContext';
import { PrivateToggle, SafeBanner, SafeEmpty } from '@/components/PrivateSafe';
import OfflineSavedBanner from '@/components/OfflineSavedBanner';
import { useOfflineListPersist } from '@/hooks/useOfflineListPersist';
import { useAppOnline } from '@/hooks/useAppOnline';
import { useOpenById } from '@/hooks/useOpenById';
import PageHeader from '@/components/ui/PageHeader';

const PHOTO_MAX = 15 * 1024 * 1024;
const PHOTO_SIDES = 2;

const PHOTO_EXT = /\.(jpe?g|png|webp)$/i;

function isCardPhoto(file: File): boolean {
  const type = file.type.toLowerCase();
  if (type === 'image/jpeg' || type === 'image/jpg' || type === 'image/png' || type === 'image/webp') return true;
  return PHOTO_EXT.test(file.name);
}

type CardRow = {
  _id: string;
  type: CardType;
  nickname: string;
  fields: CardField[];
  isPrivate?: boolean;
};

export default function CardsClient() {
  const { toast, confirm } = useFeedback();
  const { privateSafe } = useUser();
  const { status } = useSession();
  const online = useAppOnline();
  const { persist, durableRead } = useOfflineListPersist('cards');

  const [cards, setCards] = useState<CardRow[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);

  const [mode, setMode] = useState<'pick' | 'edit' | 'view' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState<CardType>('payment');
  const [nickname, setNickname] = useState('');
  const [fields, setFields] = useState<CardField[]>(blankFields('payment'));
  const [cardPrivate, setCardPrivate] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [listOpen, setListOpen] = useState<Record<string, boolean>>({});
  const [bankOther, setBankOther] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [previews, setPreviews] = useState<string[]>([]);
  const [viewing, setViewing] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const previewsRef = useRef<string[]>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraGen = useRef(0);
  const scanGen = useRef(0);

  const cacheKey = `${privateSafe ? '1' : '0'}`;

  const apply = useCallback((data: { cards: CardRow[] }) => {
    setCards(data.cards || []);
  }, []);

  const load = useCallback(async (force?: boolean) => {
    await runStaleQuery({
      namespace: AppCacheNs.cardsWorkspace,
      cacheKey,
      force,
      ui: { setLoading, setRefreshing, setFailed },
      fetch: async () => {
        const res = await getCardsWorkspace();
        if (!res.success) throw new Error(res.error || 'Failed');
        return { cards: res.cards as CardRow[] };
      },
      apply,
      persist: async (data) => persist(data.cards),
      durableRead: async () => {
        const raw = await durableRead();
        if (!raw) return null;
        if (Array.isArray(raw)) return { cards: raw as CardRow[] };
        const o = raw as { cards?: CardRow[] };
        return o.cards ? { cards: o.cards } : null;
      },
    });
  }, [cacheKey, apply, persist, durableRead]);

  useEffect(() => { if (status === 'authenticated') load(); }, [status, privateSafe, load]);

  const reload = () => {
    invalidateCardsCache();
    invalidateSearchCache();
    load(true);
  };

  const copyValue = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast('Copied', 'success');
    } catch {
      toast('Could not copy', 'error');
    }
  };

  const openView = (card: CardRow) => {
    setEditingId(card._id);
    setType(card.type);
    setNickname(card.nickname);
    setFields(card.fields || []);
    setCardPrivate(!!card.isPrivate);
    setRevealed({});
    setBankOther(false);
    setMode('view');
  };

  useOpenById(!loading, (id) => {
    const c = cards.find(x => String(x._id) === id);
    if (c) openView(c);
  });

  const startAdd = () => {
    setEditingId(null);
    setNickname('');
    setCardPrivate(privateSafe);
    setRevealed({});
    setBankOther(false);
    setMode('pick');
  };

  const clearPhotos = () => {
    previewsRef.current.forEach(url => URL.revokeObjectURL(url));
    previewsRef.current = [];
    setPreviews([]);
    setViewing(false);
  };

  const showPhotos = (files: File[], mode: 'replace' | 'add') => {
    const made = files.slice(0, PHOTO_SIDES).map(file => URL.createObjectURL(file));
    const prev = previewsRef.current;
    let next: string[];
    if (mode === 'replace') {
      prev.forEach(url => URL.revokeObjectURL(url));
      next = made;
    } else if (prev.length >= PHOTO_SIDES) {
      URL.revokeObjectURL(prev[prev.length - 1]);
      made.slice(1).forEach(url => URL.revokeObjectURL(url));
      next = [prev[0], made[0]];
    } else {
      next = [...prev, ...made].slice(0, PHOTO_SIDES);
    }
    previewsRef.current = next;
    setPreviews(next);
    setViewing(false);
  };

  const pickType = (next: CardType) => {
    clearPhotos();
    setType(next);
    setFields(blankFields(next));
    setBankOther(false);
    setMode('edit');
  };

  const startEdit = () => {
    clearPhotos();
    setFields(fieldsForForm(type, fields));
    setBankOther(false);
    setMode('edit');
  };

  const stopCamera = () => {
    cameraGen.current += 1;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  };

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    previewsRef.current.forEach(url => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    if (!viewing) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setViewing(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewing]);

  const close = () => {
    scanGen.current += 1;
    stopCamera();
    clearPhotos();
    setScanning(false);
    setBankOther(false);
    setMode(null);
  };

  const openCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast('This browser cannot open the camera.', 'error');
      return;
    }
    stopCamera();
    const gen = ++cameraGen.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
      if (gen !== cameraGen.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      setCameraOn(true);
    } catch {
      if (gen !== cameraGen.current) return;
      toast('The camera could not be opened. Choose a photo from files.', 'error');
    }
  };

  const bindVideo = (node: HTMLVideoElement | null) => {
    videoRef.current = node;
    if (!node || !streamRef.current) return;
    node.srcObject = streamRef.current;
    void node.play().catch(() => {});
  };

  const applyScan = (scan: CardScan) => {
    if (type === 'custom') {
      if (!scan.custom.length) return;
      setFields(prev => {
        const kept = prev.filter(f => f.label.trim() || f.value.trim());
        const next = kept.map(f => ({ ...f }));
        for (const row of scan.custom) {
          if (next.length >= CUSTOM_MAX) break;
          next.push({ key: `f${next.length + 1}`, label: row.label, value: row.value, secret: false });
        }
        return next.length ? next : blankFields('custom');
      });
    } else {
      const bankEmpty = !fields.some(f => f.key === 'bank' && f.value.trim());
      if (bankEmpty && scan.values.bank && (BANK_NAMES as readonly string[]).includes(scan.values.bank)) setBankOther(false);
      setFields(prev => prev.map(f => {
        const next = scan.values[f.key];
        if (!next || f.value.trim()) return f;
        return { ...f, value: next };
      }));
    }
    if (scan.nickname) setNickname(current => current.trim() ? current : scan.nickname);
  };

  const scanPhotos = async (picked: File[], how: 'replace' | 'add') => {
    if (!picked.length) return;
    const files = picked.slice(0, PHOTO_SIDES);
    for (const file of files) {
      if (file.size > PHOTO_MAX) {
        toast('That photo is too large.', 'error');
        return;
      }
      if (!isCardPhoto(file)) {
        toast('Use a JPG or PNG.', 'error');
        return;
      }
    }
    const gen = ++scanGen.current;
    showPhotos(files, how);
    setScanning(true);
    try {
      const { readCardImage } = await import('@/lib/readCardImage');
      let merged: CardScan = { values: {}, nickname: '', custom: [] };
      let read = 0;
      let missed = 0;
      for (const file of files) {
        if (gen !== scanGen.current) return;
        try {
          const text = await readCardImage(file);
          const scan = readCardText(type, text);
          if (!scanHasDetails(scan)) {
            missed += 1;
            continue;
          }
          merged = mergeCardScans(merged, scan);
          read += 1;
        } catch {
          missed += 1;
        }
      }
      if (gen !== scanGen.current) return;
      if (!read) {
        toast(missed > 1 ? 'Could not read a card from those pictures. Try a clearer picture.' : 'Could not read a card from that photo. Try a clearer picture.', 'error');
        return;
      }
      applyScan(merged);
      if (picked.length > PHOTO_SIDES) toast('A card has two sides. Only the first two pictures were read.', 'info');
      else if (missed) toast('One picture could not be read. Check the fields, then save.', 'info');
      else toast('Check the fields, then save.', 'info');
    } catch {
      if (gen !== scanGen.current) return;
      toast('Could not read that photo.', 'error');
    } finally {
      if (gen === scanGen.current) setScanning(false);
    }
  };

  const snapPhoto = async () => {
    const video = videoRef.current;
    if (!video?.videoWidth) {
      toast('The camera is not ready yet.', 'error');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    stopCamera();
    if (!blob) {
      toast('Could not take the photo.', 'error');
      return;
    }
    void scanPhotos([new File([blob], 'card.jpg', { type: 'image/jpeg' })], 'add');
  };

  const save = async () => {
    setSaving(true);
    const payload = {
      type,
      nickname,
      fields,
      isPrivate: cardPrivate,
    };
    const res = editingId ? await updateCard(editingId, payload) : await createCard(payload);
    setSaving(false);
    if (!res.success) return toast(res.error || 'Could not save', 'error');
    toast('Saved', 'success');
    close();
    reload();
  };

  const remove = async () => {
    if (!editingId) return;
    if (!await confirm({
      title: 'Delete this card?',
      message: 'The numbers are removed from the app. This cannot be undone.',
      danger: true,
      confirmLabel: 'Delete',
    })) return;
    const res = await deleteCard(editingId);
    if (!res.success) return toast(res.error || 'Could not delete', 'error');
    toast('Deleted', 'success');
    close();
    reload();
  };

  const setField = (key: string, patch: Partial<CardField>) => {
    setFields(prev => prev.map(f => f.key === key ? { ...f, ...patch } : f));
  };

  const addCustom = () => {
    setFields(prev => {
      if (prev.length >= 16) return prev;
      let n = prev.length + 1;
      let key = `f${n}`;
      const used = new Set(prev.map(f => f.key));
      while (used.has(key)) key = `f${++n}`;
      return [...prev, { key, label: '', value: '', secret: false }];
    });
  };

  const shown = cards.filter(c => {
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    return c.nickname.toLowerCase().includes(needle) || CARD_TYPE_META[c.type].title.toLowerCase().includes(needle);
  });

  const primaryOf = (card: CardRow) => primaryField(card.type, card.fields);

  return (
    <div className="container cards-page">
      <PageHeader
        title="Cards"
        count={cards.length ? `${cards.length} saved` : undefined}
        trailing={online ? (
          <button type="button" className="btn-primary" style={{ padding: '10px 16px', borderRadius: 14, fontWeight: 800 }} onClick={startAdd}>
            Add
          </button>
        ) : undefined}
      />

      <OfflineSavedBanner />
      <SafeBanner noun="cards" />
      {refreshing && !loading && (
        <p style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', fontWeight: 600 }} aria-live="polite">Updating…</p>
      )}

      <div className="cards-tools">
        <input className="field" value={q} onChange={e => setQ(e.target.value)} placeholder="Find a card" aria-label="Find a card" />
      </div>

      {loading && <Loading variant="inline" label="Loading cards" />}
      {failed && !loading && <LoadError what="your cards" onRetry={() => load(true)} />}

      {!loading && !failed && shown.length === 0 && (
        privateSafe && !q
          ? <SafeEmpty noun="cards" />
          : <p className="empty-hint">{q ? 'No card with that name.' : hintFor('/cards')}</p>
      )}

      {!loading && !failed && shown.length > 0 && (
        <div className="cards-list">
          {shown.map(card => {
            const primary = primaryOf(card);
            const hint = listHint(card.type, card.fields);
            return (
              <article key={card._id} className={`face-item${card.type === 'payment' ? ' is-payment' : ''}`}>
                <button
                  type="button"
                  className="face-hit"
                  aria-label={`${card.nickname}, ${CARD_TYPE_META[card.type].title}${hint ? `, ${hint}` : ''}`}
                  onClick={() => openView(card)}
                >
                  <CardFace type={card.type} nickname={card.nickname} fields={card.fields} revealed={!!listOpen[card._id]} />
                </button>
                <div className="face-acts">
                  <button
                    type="button"
                    className="face-act"
                    aria-label={listOpen[card._id] ? `Hide ${card.nickname}` : `Show ${card.nickname}`}
                    onClick={() => setListOpen(r => ({ ...r, [card._id]: !r[card._id] }))}
                  >
                    {listOpen[card._id] ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  {primary?.value && (
                    <button type="button" className="face-act" aria-label={`Copy ${card.nickname}`} onClick={() => copyValue(primary.value)}>
                      <Copy size={15} />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {mode && (
        <div className="sheet-overlay" onClick={close}>
          <div className={`sheet${mode === 'pick' ? '' : ' cards-sheet'}`} role="dialog" aria-modal="true" aria-labelledby="card-sheet-title" onClick={e => e.stopPropagation()}>
            <div className="sheet-grip" aria-hidden="true" />
            <div className="sheet-head">
              <h2 id="card-sheet-title">
                {mode === 'pick' ? 'New card' : mode === 'edit' ? (editingId ? 'Edit card' : CARD_TYPE_META[type].title) : nickname}
              </h2>
              <button type="button" className="icon-btn" onClick={close} aria-label="Close"><X size={18} /></button>
            </div>

            {mode === 'pick' && (
              <div className="cards-types">
                {CARD_TYPES.map(t => (
                  <button key={t} type="button" className="cards-type" onClick={() => pickType(t)}>
                    <b>{CARD_TYPE_META[t].title}</b>
                    <span>{t === 'custom' ? 'Your own fields' : 'Usual fields, ready to copy'}</span>
                  </button>
                ))}
              </div>
            )}

            {mode === 'view' && (
              <div className="cards-view">
                <div className="cf-stage">
                  <CardFace
                    type={type}
                    nickname={nickname}
                    fields={fields}
                    revealed={type !== 'custom' && !!(primaryKey(type) && revealed[primaryKey(type)!])}
                    open={type === 'custom' ? revealed : undefined}
                    onToggleReveal={type === 'custom' ? undefined : () => {
                      const key = primaryKey(type);
                      if (!key) return;
                      setRevealed(r => ({ ...r, [key]: !r[key] }));
                    }}
                  />
                </div>
                <div className="cards-view-main">
                  <p className="cards-meta" style={{ marginTop: 0 }}>
                    <span className="chip">{CARD_TYPE_META[type].title}</span>
                  </p>
                  {fields.map(field => {
                    const open = !field.secret || revealed[field.key];
                    const shown = open ? displayValue(type, field) : maskedValue(field.value);
                    return (
                      <div key={field.key} className="cards-value">
                        <button type="button" className="cards-value-hit" onClick={() => copyValue(field.value)}>
                          <span className="cards-label" style={{ marginBottom: 2 }}>{field.label}</span>
                          <span style={{ display: 'block' }}>{shown}</span>
                        </button>
                        {field.secret && (
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={open ? `Hide ${field.label}` : `Show ${field.label}`}
                            onClick={() => setRevealed(r => ({ ...r, [field.key]: !r[field.key] }))}
                          >
                            {open ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        )}
                        <button type="button" className="icon-btn" aria-label={`Copy ${field.label}`} onClick={() => copyValue(field.value)}>
                          <Copy size={16} />
                        </button>
                      </div>
                    );
                  })}
                  <div className="cards-actions">
                    {online && (
                      <>
                        <button type="button" className="btn-primary" onClick={startEdit}><Pencil size={15} /> Edit</button>
                        <button type="button" className="icon-btn" aria-label="Delete card" onClick={remove}><Trash2 size={16} /></button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {mode === 'edit' && (
              <form className="cards-edit-layout" onSubmit={e => { e.preventDefault(); save(); }}>
                <div className="cf-stage" aria-hidden="true">
                  <CardFace type={type} nickname={nickname || 'Card'} fields={fields} revealed />
                </div>
                <div className="cards-scan">
                  <input
                    ref={photoRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    multiple
                    hidden
                    onChange={e => {
                      const picked = Array.from(e.target.files || []);
                      e.target.value = '';
                      void scanPhotos(picked, 'replace');
                    }}
                  />
                  {cameraOn ? (
                    <div className="cards-cam">
                      <video ref={bindVideo} autoPlay playsInline muted />
                      <div className="cards-scan-row">
                        <button type="button" className="cards-scan-btn" onClick={() => void snapPhoto()}>
                          <Camera size={16} />
                          Use this photo
                        </button>
                        <button type="button" className="cards-scan-btn" onClick={stopCamera}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="cards-scan-row">
                      <button
                        type="button"
                        className="cards-scan-btn"
                        disabled={scanning}
                        aria-busy={scanning}
                        onClick={() => void openCamera()}
                      >
                        <Camera size={16} />
                        Take a photo
                      </button>
                      <button
                        type="button"
                        className="cards-scan-btn"
                        disabled={scanning}
                        onClick={() => { stopCamera(); photoRef.current?.click(); }}
                      >
                        <ImageIcon size={16} />
                        From files
                      </button>
                    </div>
                  )}
                  {previews.length > 0 && (
                    <button type="button" className="cards-scan-view" onClick={() => setViewing(true)}>
                      View uploaded images
                    </button>
                  )}
                  <p className="cards-scan-note" aria-live="polite">
                    {scanning ? 'Reading the pictures…' : cameraOn ? 'Point the camera at the card.' : 'From files takes up to 2 pictures. Hold Ctrl to choose both sides. They are not saved.'}
                  </p>
                </div>
                <div className="cards-sheet-fields">
                <div className="cards-field">
                  <label htmlFor="card-name">Name</label>
                  <input id="card-name" className="field" value={nickname} onChange={e => setNickname(e.target.value)} placeholder="HDFC, Aadhaar, office gate…" maxLength={80} required autoFocus />
                </div>

                {type === 'custom' ? (
                  <>
                    {fields.map(field => (
                      <div key={field.key} className="cards-custom-row">
                        <div className="cards-custom-top">
                          <input className="field" aria-label="Field label" value={field.label} placeholder="Label" maxLength={40} onChange={e => setField(field.key, { label: e.target.value })} />
                          <button type="button" className="icon-btn" aria-label="Remove field" onClick={() => setFields(prev => prev.filter(f => f.key !== field.key))}>
                            <X size={16} />
                          </button>
                        </div>
                        <input className="field" aria-label="Field value" value={field.value} placeholder="Value" maxLength={500} onChange={e => setField(field.key, { value: e.target.value })} />
                        <label className="cards-secret">
                          <input type="checkbox" checked={field.secret} onChange={e => setField(field.key, { secret: e.target.checked })} />
                          Hide until I tap the eye
                        </label>
                      </div>
                    ))}
                    <button type="button" className="cards-add-field" onClick={addCustom} disabled={fields.length >= 16}>
                      <Plus size={14} /> Add field
                    </button>
                  </>
                ) : (
                  CARD_TYPE_META[type].fields.map(spec => {
                    const field = fields.find(f => f.key === spec.key);
                    const value = field?.value || '';
                    const write = (next: string) => setField(spec.key, { value: next, label: spec.label, secret: spec.secret });
                    if (spec.key === 'kind') {
                      return (
                        <div key={spec.key} className="cards-field">
                          <label htmlFor="card-kind">Card</label>
                          <select
                            id="card-kind"
                            className="field"
                            value={value === 'credit' || value === 'debit' ? value : ''}
                            required
                            onChange={e => write(e.target.value)}
                          >
                            <option value="">Credit or debit</option>
                            <option value="credit">Credit</option>
                            <option value="debit">Debit</option>
                          </select>
                        </div>
                      );
                    }
                    if (spec.key === 'bank') {
                      const known = (BANK_NAMES as readonly string[]).includes(value);
                      const other = bankOther || (!known && value !== '');
                      return (
                        <div key={spec.key} className="cards-field">
                          <label htmlFor="card-bank">Bank</label>
                          <select
                            id="card-bank"
                            className="field"
                            value={known ? value : other ? '__other__' : ''}
                            onChange={e => {
                              if (e.target.value === '__other__') {
                                setBankOther(true);
                                if (known) write('');
                                return;
                              }
                              setBankOther(false);
                              write(e.target.value);
                            }}
                          >
                            <option value="">Choose a bank</option>
                            {BANK_NAMES.map(name => <option key={name} value={name}>{name}</option>)}
                            <option value="__other__">Other</option>
                          </select>
                          {other && (
                            <input
                              className="field"
                              style={{ marginTop: 8 }}
                              aria-label="Other bank"
                              value={value}
                              placeholder="Bank name"
                              maxLength={120}
                              onChange={e => write(e.target.value)}
                            />
                          )}
                        </div>
                      );
                    }
                    return (
                      <div key={spec.key} className={`cards-field${spec.key === 'address' ? ' cards-span' : ''}`}>
                        <label htmlFor={`card-${spec.key}`}>{spec.label}</label>
                        <input
                          id={`card-${spec.key}`}
                          className="field"
                          value={value}
                          placeholder={spec.placeholder}
                          autoComplete="off"
                          inputMode={
                            spec.key === 'expiry' && type === 'payment'
                            || (type === 'payment' && (spec.key === 'number' || spec.key === 'cvv' || spec.key === 'pin'))
                            || (type === 'aadhaar' && spec.key === 'number')
                              ? 'numeric'
                              : undefined
                          }
                          maxLength={spec.key === 'expiry' && type === 'payment' ? 5 : undefined}
                          required={spec.primary === true}
                          onChange={e => write(
                            spec.key === 'expiry' && type === 'payment'
                              ? formatExpiryInput(e.target.value, value)
                              : e.target.value,
                          )}
                        />
                      </div>
                    );
                  })
                )}

                <PrivateToggle value={cardPrivate} onChange={setCardPrivate} />

                <div className="cards-actions">
                  <button type="submit" className="btn-primary" disabled={saving || scanning}>{saving ? 'Saving…' : 'Save'}</button>
                </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      {viewing && (
        <div className="cards-photo-view" role="dialog" aria-modal="true" aria-label="Uploaded images" onClick={() => setViewing(false)}>
          <button type="button" className="icon-btn cards-photo-close" aria-label="Close images" onClick={() => setViewing(false)}>
            <X size={16} />
          </button>
          <div className="cards-photo-stack" onClick={e => e.stopPropagation()}>
            {previews.map((url, i) => (
              // Local preview only. next/image would send the picture to the optimizer.
              // eslint-disable-next-line @next/next/no-img-element
              <img key={url} src={url} alt={previews.length > 1 ? `Uploaded image ${i + 1}` : 'Uploaded image'} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
