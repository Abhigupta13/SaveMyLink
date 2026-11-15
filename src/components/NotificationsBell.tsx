'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell } from 'lucide-react';
import { useNavIntent } from '@/components/NavIntentContext';
import { unreadNotificationCount } from '@/actions/notifications';
import { AppCacheNs } from '@/lib/appDataCache';
import { cacheGet, cacheIsFresh, cacheSet } from '@/lib/clientQueryCache';

const NOTIF_FRESH_MS = 60_000;

/**
 * The way in to /notifications, and the only place the count is shown.
 *
 * Refetched on navigation rather than polled. A timer would mean every open tab hitting the
 * database on a schedule forever for a number that only matters when somebody looks at it, and the
 * moment a person actually cares is the moment they move around the app. It is also why the count
 * is allowed to be a few seconds stale: it is a nudge, not a readout.
 *
 * Renders nothing at all when there is nothing to say — an always-present bell showing zero is
 * furniture, and this app puts the bell next to a wordmark where space is already tight.
 */
/**
 * `rail` renders it as one of the desktop rail's own items — icon above a label, full width — so it
 * matches Home, Links and Notes instead of being a bordered 36px box tucked at the bottom-left.
 * That was the bug: .rail-avatar centres itself with `margin: 0 auto`, this did not, so under
 * .rail-bottom's default stretch a fixed-width child sat hard against the left edge, unlabelled,
 * in a column where everything else is centred and captioned.
 */
export default function NotificationsBell({
  className = '', variant = 'icon',
}: { className?: string; variant?: 'icon' | 'rail' }) {
  const [count, setCount] = useState(0);
  const pathname = usePathname();
  const { effectivePath } = useNavIntent();

  useEffect(() => {
    let cancelled = false;
    const cached = cacheGet<number>(AppCacheNs.notifications, 'unread');
    if (cached && cacheIsFresh(cached.fetchedAt, NOTIF_FRESH_MS)) {
      setCount(cached.data);
      return;
    }
    unreadNotificationCount()
      .then(n => {
        if (cancelled) return;
        cacheSet(AppCacheNs.notifications, 'unread', n);
        setCount(n);
      })
      .catch(() => { /* a count that cannot be fetched is a bell without a badge, not an error */ });
    return () => { cancelled = true; };
  }, [pathname]);

  const label = count > 0
    ? `Notifications, ${count} new`
    : 'Notifications';

  /* 9+ rather than a three-digit number: the badge rides on a small control, and the difference
     between 40 and 400 unread changes nothing about what the person does next. */
  const badge = count > 0 && <span className="bell-badge" aria-hidden="true">{count > 9 ? '9+' : count}</span>;
  const active = effectivePath === '/notifications';

  if (variant === 'rail') {
    return (
      <Link
        href="/notifications"
        className={`rail-item bell-rail ${active ? 'active' : ''} ${className}`.trim()}
        aria-label={label} aria-current={active ? 'page' : undefined}
      >
        <span className="bell-wrap" aria-hidden="true"><Bell size={20} strokeWidth={2.2} />{badge}</span>
        <span>Alerts</span>
      </Link>
    );
  }

  return (
    <Link href="/notifications" className={`bell-wrap icon-btn ${className}`.trim()} aria-label={label} title={label}>
      <Bell size={18} strokeWidth={2.2} aria-hidden="true" />
      {badge}
    </Link>
  );
}
