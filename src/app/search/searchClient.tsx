'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { searchAll } from '@/actions/search';
import { AppCacheNs } from '@/lib/appDataCache';
import { cacheGet, cacheIsFresh, cacheSet } from '@/lib/clientQueryCache';
import { Search, ArrowLeft } from 'lucide-react';
import Loading from '@/components/ui/Loading';
import LoadError from '@/components/ui/LoadError';
import { formatDay } from '@/lib/time';
import PageHeader from '@/components/ui/PageHeader';
import { hrefForSearchHit } from '@/lib/searchHrefs';

function SearchPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [results, setResults] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastQueryRef = useRef('');
  // Bumped by the retry button. Re-running the same query needs something in the dep list to
  // change, and editing `q` to force that would alter what the user typed.
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const trimmed = q.trim();
    if (!trimmed) { setResults(null); setLoading(false); setRefreshing(false); return; }
    const cacheKey = trimmed.toLowerCase();
    const timer = setTimeout(async () => {
      lastQueryRef.current = cacheKey;
      const cached = cacheGet<any>(AppCacheNs.search, cacheKey);
      if (cached) {
        setResults(cached.data);
        setFailed(false);
        setLoading(false);
        if (cacheIsFresh(cached.fetchedAt)) return;
        setRefreshing(true);
      } else {
        setLoading(true);
        setFailed(false);
      }
      try {
        const res = await searchAll(trimmed);
        if (lastQueryRef.current !== cacheKey) return;
        if (res.success) {
          setResults(res);
          cacheSet(AppCacheNs.search, cacheKey, res);
          setFailed(false);
        } else if (!cached) setFailed(true);
      } catch {
        if (lastQueryRef.current === cacheKey && !cached) setFailed(true);
      } finally {
        if (lastQueryRef.current === cacheKey) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [q, retry]);

  const section = (label: string, items: any[], render: (item: any) => React.ReactNode) =>
    items?.length > 0 && (
      <div style={{ marginBottom: '28px' }}>
        <p style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>{label}</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>{items.map(render)}</div>
      </div>
    );

  const card = (key: string, onClick: () => void, primary: string, secondary?: string, shared?: string | null) => (
    <button key={key} onClick={onClick} style={{
      textAlign: 'left', padding: '14px 18px', borderRadius: '16px', background: 'var(--bg-secondary)',
      border: '1px solid var(--border-color)', cursor: 'pointer', color: 'var(--text-primary)'
    }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '0.95rem' }}>
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{primary}</span>
        {shared && <span className="chip">{shared}</span>}
      </span>
      {secondary && <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{secondary}</span>}
    </button>
  );

  return (
    <div className="container" style={{ padding: '24px 16px 120px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
        <button className="icon-btn" onClick={() => router.back()} aria-label="Go back" title="Go back"><ArrowLeft size={18} /></button>
        <PageHeader title="Search" />
      </div>
      {/* .search-bar rather than inline styles: the focus ring belongs on this container, and an
          inline style cannot express :focus-within. The input inside is only the text layer. */}
      <div className="search-bar">
        <Search size={20} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} aria-hidden="true" />
        <input
          type="text" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Links, tasks, cards, projects, meeting transcripts…"
          aria-label="Search everything"
          autoFocus
        />
      </div>

      {loading && <Loading variant="inline" label="Searching" />}
      {refreshing && !loading && (
        <p style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', fontWeight: 600 }} aria-live="polite">Updating results…</p>
      )}
      {failed && !loading && <LoadError what="those results" onRetry={() => setRetry(n => n + 1)} />}

      {results && !loading && (
        <>
          {section('Links', results.links, (l: any) =>
            card(l._id, () => router.push(hrefForSearchHit('link', l)), l.title || l.url, l.url))}
          {section('Notes', results.notes, (n: any) =>
            card(n._id, () => router.push(hrefForSearchHit('note', n)), n.title || (n.body || '').slice(0, 60), n.projectName))}
          {section('Tasks', results.tasks, (t: any) =>
            card(t._id, () => router.push(hrefForSearchHit('task', t)), t.title, t.dueAt ? `Due ${formatDay(t.dueAt)}` : undefined, t.projectName))}
          {section('Projects', results.projects, (p: any) =>
            card(p._id, () => router.push(hrefForSearchHit('project', p)), p.name))}
          {section('Meetings', results.moms, (m: any) =>
            card(m._id, () => router.push(hrefForSearchHit('mom', m)), m.title, m.projectName))}
          {section('Cards', results.cards, (c: any) =>
            card(c._id, () => router.push(hrefForSearchHit('card', c)), c.nickname, c.typeLabel))}
          {section('Expenses', results.expenses, (e: any) =>
            card(e._id, () => router.push(hrefForSearchHit('expense', e)), e.title || 'Expense'))}
          {section('Contacts', results.contacts, (c: any) =>
            card(c._id, () => router.push(hrefForSearchHit('contact', c)), c.name, c.email || c.phone))}
          {section('Digi Locker', results.documents, (d: any) =>
            card(d._id, () => router.push(hrefForSearchHit('document', d)), d.name, d.projectName))}
          {!results.links?.length && !results.notes?.length && !results.tasks?.length && !results.projects?.length && !results.moms?.length && !results.cards?.length && !results.expenses?.length && !results.contacts?.length && !results.documents?.length && (
            <p style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '40px', fontWeight: 600 }}>Nothing found for “{q}”.</p>
          )}
        </>
      )}
    </div>
  );
}

export default function SearchClient() {
  return <Suspense fallback={null}><SearchPageInner /></Suspense>;
}
