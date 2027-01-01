import { NATIVE_SCHEME } from '@/lib/nativeAuth';

/** Jarvis should open the panel (greet + listen). */
export function isJarvisLaunchUrl(raw: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw, typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
    if (u.searchParams.get('jarvis') === '1') return true;
    if (u.protocol === `${NATIVE_SCHEME}:`) {
      const action = (u.host || u.pathname.replace(/^\/+/, '')).toLowerCase();
      return action === 'jarvis';
    }
    return false;
  } catch {
    return false;
  }
}