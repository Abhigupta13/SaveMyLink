'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { getLinksPageData } from '@/actions/link';
import CategoryFilter from '@/components/CategoryFilter';
import LinksDisplay from '@/components/LinksDisplay';
import { SafeBanner, SafeEmpty } from '@/components/PrivateSafe';
import { useUser } from '@/components/UserContext';
import { useView } from '@/components/ViewContext';
import { AppCacheNs, invalidateLinksCache } from '@/lib/appDataCache';
import { runStaleQuery } from '@/lib/runStaleQuery';
import Loading from '@/components/ui/Loading';
import OfflineSavedBanner from '@/components/OfflineSavedBanner';
import { useOfflineListPersist } from '@/hooks/useOfflineListPersist';
import PageHeader from '@/components/ui/PageHeader';
import ListSearchBar from '@/components/ui/ListSearchBar';
import { useOpenById } from '@/hooks/useOpenById';

export default function LinksClient() {
  const searchParams = useSearchParams();
  const { privateSafe } = useUser();
  const { columns } = useView();
  const { persist, durableRead } = useOfflineListPersist('links');

  const [categoryId, setCategoryId] = useState<string | undefined>(() => {
    const c = searchParams.get('category');
    return c && c !== 'all' ? c : undefined;
  });
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [openId, setOpenId] = useState<string | null>(null);
  const [page, setPage] = useState(() => Number(searchParams.get('page')) || 1);

  const [links, setLinks] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);

  const limit = columns === 1 ? 10 : columns === 2 ? 20 : 40;

  useEffect(() => {
    queueMicrotask(() => {
      const c = searchParams.get('category');
      setCategoryId(c && c !== 'all' ? c : undefined);
      setSearch(searchParams.get('search') || '');
      setPage(Number(searchParams.get('page')) || 1);
    });
  }, [searchParams]);

  const searchQ = search.trim() || undefined;
  const cacheKey = `${categoryId || 'all'}:${searchQ || ''}:${page}:${privateSafe ? '1' : '0'}:${columns}`;

  const load = useCallback(async (force?: boolean) => {
    await runStaleQuery({
      namespace: AppCacheNs.links,
      cacheKey,
      force,
      ui: { setLoading, setRefreshing, setFailed },
      fetch: async () => {
        const res = await getLinksPageData(categoryId, page, limit, searchQ, privateSafe);
        if (!res.success) throw new Error(res.error || 'Failed');
        return {
          links: res.links,
          totalCount: res.totalCount,
          categories: res.categories,
        };
      },
      apply: (data) => {
        setLinks(data.links);
        setTotalCount(data.totalCount);
        setCategories(data.categories);
      },
      persist: async (data) => {
        await persist(data.links);
      },
      durableRead: async () => {
        const raw = await durableRead();
        if (!raw) return null;
        const links = Array.isArray(raw) ? raw : (raw as { links?: unknown[] }).links;
        if (!links) return null;
        return {
          links,
          totalCount: links.length,
          categories: [],
        };
      },
    });
  }, [cacheKey, categoryId, page, limit, searchQ, privateSafe, persist, durableRead]);

  const reload = useCallback(() => {
    invalidateLinksCache();
    void load(true);
  }, [load]);

  useOpenById(!loading, (id) => setOpenId(id), { clearAfter: true });

  useEffect(() => {
    load();
  }, [load]);

  const onCategoryChange = useCallback((id: string | null) => {
    const next = id || undefined;
    setCategoryId(next);
    setPage(1);
    const params = new URLSearchParams(searchParams.toString());
    if (next) params.set('category', next);
    else params.delete('category');
    params.delete('page');
    const qs = params.toString();
    window.history.replaceState(null, '', `/links${qs ? `?${qs}` : ''}`);
  }, [searchParams]);

  return (
    <main className="container links-page-container">
      <PageHeader title="Links" count={totalCount ? `${totalCount} saved` : undefined} />
      <ListSearchBar value={search} onChange={setSearch} placeholder="Filter saved links" />
      {refreshing && !loading && (
        <p style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', fontWeight: 600, marginBottom: 8 }} aria-live="polite">
          Syncing links…
        </p>
      )}
      <CategoryFilter
        categories={categories}
        activeCategoryId={categoryId}
        onCategoryChange={onCategoryChange}
        onCategoriesChanged={reload}
      />

      <OfflineSavedBanner />
      <SafeBanner noun="links" open={privateSafe} />

      {loading && links.length === 0 ? (
        <Loading label="Loading your links" />
      ) : failed && links.length === 0 ? (
        <div className="empty-state" style={{ marginTop: '24px' }}>
          <p style={{ fontWeight: 800 }}>Could not load links</p>
          <button type="button" className="btn-primary" style={{ marginTop: 12 }} onClick={() => { invalidateLinksCache(); load(true); }}>
            Retry
          </button>
        </div>
      ) : links.length > 0 ? (
        <LinksDisplay
          key={`${categoryId || 'all'}-${searchQ || ''}-${privateSafe}-${columns}`}
          links={links.filter(l => {
            const q = search.trim().toLowerCase();
            if (!q) return true;
            return (l.title || '').toLowerCase().includes(q) || (l.url || '').toLowerCase().includes(q);
          })}
          categories={categories}
          totalCount={totalCount}
          categoryId={categoryId}
          search={searchQ}
          privateSafe={privateSafe}
          highlightId={openId}
          onMutated={reload}
        />
      ) : privateSafe && !search.trim() ? (
        <SafeEmpty noun="links" />
      ) : (
        <div className="empty-state" style={{ marginTop: '24px' }}>
          <p style={{ fontWeight: 800, marginBottom: '4px' }}>{search ? 'No matches' : categoryId ? 'Nothing in this category yet' : 'Nothing saved yet'}</p>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: 8 }}>
            {search.trim() ? 'Try a different filter.' : 'Tap + to save a link.'}
          </p>
        </div>
      )}
    </main>
  );
}
