import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server"
import { withAuth, type NextRequestWithAuth } from "next-auth/middleware"
import { isPublicPath } from "@/lib/sessionGate"

/* Next 16 renamed the `middleware` convention to `proxy`; the old filename still works but is
   deprecated. The runtime here is nodejs and cannot be configured, which is fine — withAuth only
   verifies the session cookie.

   `x-pathname` is the path the nav paints on the first server render. `usePathname()` can come
   back as `/` from that render while the browser is already on the page that was requested, and
   the rail then hydrates the wrong tab. The header is the request URL, overwritten here so a
   caller cannot supply their own. It only chooses which tab looks selected. Every page the nav
   can show has to pass through here, including the public ones, or a missing header is read as
   Home and the same mismatch comes back. */

function continueWithPath(req: NextRequest) {
  const headers = new Headers(req.headers)
  headers.set('x-pathname', req.nextUrl.pathname)
  return NextResponse.next({ request: { headers } })
}

const guard = withAuth(
  function proxy(req: NextRequest) {
    return continueWithPath(req)
  },
  {
    pages: {
      signIn: "/auth/signin",
    },
  },
)

export default function proxy(req: NextRequest, event: NextFetchEvent) {
  if (isPublicPath(req.nextUrl.pathname)) return continueWithPath(req)
  // withAuth stamps `nextauth` on the request. Next calls this function with a plain NextRequest.
  return guard(req as NextRequestWithAuth, event)
}

// Everything is behind auth except the pages a stranger has to be able to reach: the landing page,
// the auth screens, the APK download and the terms it links to. A download link that demands a
// login before it will hand over the app is a link nobody installs.
//
// The matcher only skips files. Public pages still enter `proxy` so they can stamp `x-pathname`;
// `isPublicPath` is what lets them through without a session. `suspended` is public for the same
// reason `auth` is: the person who needs to read it is, by definition, the person this gate has
// just refused. Behind the gate it would bounce them to the sign-in page they cannot get past.
//
// Files are excluded by having an extension rather than by name. The old list named favicon.ico
// and app-debug.apk one at a time, and so missed app/icon.svg and app/apple-icon.png — Next
// serves those metadata routes from the app root, not from _next/static, so a signed-out visitor
// asking for the tab icon got a 307 to the sign-in page and no icon on the two screens every new
// visitor sees first. No route in this app has a dot in it, so the shape is safe to key on.
// `api/drive` is exempt because the Android app runs Drive consent in a Chrome Custom Tab, which
// has its own cookie jar and therefore no session — this gate bounced it to the sign-in page before
// either route could look at what it was actually holding. Both routes authorize themselves and
// always did:
//
//   connect   session, or an HMAC handoff token mintable only by a POST from a signed-in WebView
//   callback  a signed state whose uid must match the session; in the native flow the signature IS
//             the proof, and the single-use nonce cookie still binds it to the tab that started
//
// This is narrower than it looks — those are the only two routes under api/drive. `api/files` stays
// behind the gate, because that one hands out file bytes.
export const config = {
  matcher: [
    '/',
    '/((?!_next/static|_next/image|.*\\.[a-z0-9]+$).*)',
  ],
}
