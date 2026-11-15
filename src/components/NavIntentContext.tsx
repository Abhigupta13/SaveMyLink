'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

type NavIntent = {
  effectivePath: string;
  markNav: (href: string) => void;
};

const Ctx = createContext<NavIntent | null>(null);

/**
 * Highlights the destination tab on tap, before the next screen paints.
 *
 * The first paint uses `initialPath` from the request (set in src/proxy.ts), not `usePathname()`.
 * During hydration those two can disagree — the server render says `/` while the address bar is
 * already the page you opened — and the rail then fails hydration. After mount, the live path
 * takes over, including client navigations, where the layout does not render again.
 */
export function NavIntentProvider({ children, initialPath }: { children: ReactNode; initialPath: string }) {
  const livePath = usePathname();
  const [path, setPath] = useState(initialPath);
  const [navTarget, setNavTarget] = useState<string | null>(null);

  useEffect(() => {
    setPath(livePath);
  }, [livePath]);

  useEffect(() => {
    if (!navTarget) return;
    const landed = navTarget === '/'
      ? path === '/'
      : path === navTarget || path.startsWith(`${navTarget}/`);
    if (landed) setNavTarget(null);
  }, [path, navTarget]);

  const effectivePath = navTarget ?? path;
  const markNav = (href: string) => setNavTarget(href);

  return (
    <Ctx.Provider value={{ effectivePath, markNav }}>
      {children}
    </Ctx.Provider>
  );
}

export function useNavIntent(): NavIntent {
  const ctx = useContext(Ctx);
  if (!ctx) {
    throw new Error('useNavIntent must be used within NavIntentProvider');
  }
  return ctx;
}
