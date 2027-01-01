'use client';

import { Search } from 'lucide-react';

/** In-page filter — same `.search-bar` as global search. */
export default function ListSearchBar({
  value,
  onChange,
  placeholder = 'Search',
  ariaLabel = 'Search this list',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}) {
  return (
    <div className="search-bar" style={{ marginBottom: 16 }}>
      <Search size={20} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} aria-hidden />
      <input
        type="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
      />
    </div>
  );
}