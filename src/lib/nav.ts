import {
  Link as LinkIcon, StickyNote, CheckSquare, FolderOpen, Mic,
  Library, CreditCard, Users, Newspaper, Upload, Wallet, MapPin,
} from 'lucide-react';

/* Screens that carry their own frame and must not be given the app's.
 *
 * The auth pages have always been these. /suspended joins them for a stronger reason than looking
 * right: it is the one screen an account that cannot act is allowed to see, and wrapping it in a
 * bottom bar of seven destinations — every one of which now refuses — offers a way in that does
 * not exist. The session callback drops `user` for a suspended account but the session object
 * itself survives, so the "signed out" test the chrome already had does not catch them.
 */
const FRAMED = ['/auth', '/suspended'];
export const ownsItsFrame = (pathname: string) =>
  // Matched on a segment boundary, not a bare prefix. `startsWith('/auth')` also claims `/authors`
  // and `/suspended-accounts`, which would hand a future route the dead-end treatment and strip its
  // navigation for reasons nobody could find. Same trailing-slash rule `ownsKey` in lib/driveKey.ts
  // depends on, for the same reason: a prefix test without a boundary matches its own neighbours.
  FRAMED.some(base => pathname === base || pathname.startsWith(`${base}/`));

/* Single source of truth for destinations: the desktop rail, the phone bottom bar
   and the Home grid all read this, so adding a page updates every surface at once. */
// `hint` is the WHY, shown on a section's empty state and gone once it isn't empty.
export const NAV = [
  { href: '/links', Icon: LinkIcon, title: 'Links', desc: 'Saved links & categories', hint: 'The place things go so they are not lost in a chat. Always private — a link is never shared with a group.' },
  { href: '/notes', Icon: StickyNote, title: 'Notes', desc: 'Quick thoughts & long notes', hint: 'Yours until you file one under a group; then everyone there can read and edit it. Meeting notes land here too.' },
  { href: '/tasks', Icon: CheckSquare, title: 'Tasks', desc: 'Personal + project tasks with reminders', hint: 'Give a task a due time and the app chases you — a day before, an hour before, then every morning until it is done. Nobody has to.' },
  { href: '/expenses', Icon: Wallet, title: 'Expenses', desc: 'Track spending, investment & waste', hint: 'Log daily expenses, analyze weekly/monthly spending trends, and categorize investments vs wasted money.' },
  { href: '/journey', Icon: MapPin, title: 'My Journey', desc: 'Replay your Timeline as a Reel', hint: 'Export Google Timeline on this phone, pick a date range, replay trips on a map, and save a vertical video — your raw file never leaves the device.' },
  { href: '/projects', Icon: FolderOpen, title: 'Projects', desc: 'Work grouped into projects', hint: 'A group is the only thing that shares. Put people in it and their tasks, meetings and notes stay in one place — like a WhatsApp group that remembers.' },
  { href: '/mom', Icon: Mic, title: 'MOM', desc: 'Record meetings → summary → tasks', hint: 'Record the meeting and the app writes the minutes, pulls out who does what by when, and turns them into tasks that remind themselves. Nobody writes the minutes, nobody chases.' },
  { href: '/d-locker', Icon: Library, title: 'Digi Locker', railTitle: 'DigiLocker', desc: 'Documents, PDFs & files', hint: 'Contracts, IDs, drawings — private to you, or filed under a group so the team has one copy. Jarvis can read inside a PDF here.' },
  { href: '/cards', Icon: CreditCard, title: 'Cards', desc: 'IDs and payment cards, ready to copy', hint: 'Credit or debit, Aadhaar, PAN, voter ID, driving licence, passport — tap a field and it is on the clipboard. A card stays on your account. It is never shared with a group.' },
  { href: '/contacts', Icon: Users, title: 'Contacts', desc: 'People you work with', hint: 'Everyone in your groups appears here on their own. Add the rest, and invite anyone who is not on the app yet.' },
  { href: '/digest', Icon: Newspaper, title: 'Weekly digest', railTitle: 'Digest', desc: 'Saved this week · due next week', hint: 'One page for Monday morning: what you saved, what is due, what is overdue.' },
  { href: '/import', Icon: Upload, title: 'Import', desc: 'Bring in bookmarks & files', hint: 'Bring your browser bookmarks in once, so this is where everything already is.' },
] as const;

export const hintFor = (href: (typeof NAV)[number]['href']) => NAV.find(n => n.href === href)!.hint;

// Phone bottom bar: daily-use core features, everything else lives in the Home grid
export const MOBILE_NAV = ['/cards', '/notes', '/tasks', '/expenses', '/mom'];

