'use client';

import type { ReactNode } from 'react';

/** Title + optional count. No sentence lede — see docs/crud-gaps copy budget. */
export default function PageHeader({
  title,
  count,
  trailing,
}: {
  title: string;
  count?: string;
  trailing?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="page-header-main">
        <h1 className="page-title" style={{ margin: 0 }}>{title}</h1>
        {count != null && count !== '' && (
          <p className="page-subtitle" style={{ margin: '4px 0 0' }}>{count}</p>
        )}
      </div>
      {trailing != null && <div className="page-header-trail">{trailing}</div>}
    </header>
  );
}