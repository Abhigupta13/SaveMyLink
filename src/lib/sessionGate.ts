/**
 * Paths a signed-out visitor may open. The proxy calls this and nothing else decides.
 *
 * Whole segment, not a prefix. `/downloads`, `/authors`, `/terms-of-service`, `/api/drives`
 * stay behind the gate. Same class of bug as `startsWith('/auth')` in lib/nav.ts.
 *
 * `api/drive` is public because the Android consent tab has no session cookie. Those two
 * routes authorize themselves. `api/files` is not in this list: that one hands out bytes.
 */
export function isPublicPath(pathname: string): boolean {
  if (pathname === '/') return true
  return /^\/(?:api\/auth|api\/drive|auth|terms|download|suspended)(?:\/|$)/.test(pathname)
}
