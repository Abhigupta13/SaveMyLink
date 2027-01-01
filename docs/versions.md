# Versions

Two product versions, plus this log.

| Track | Bump when | Source of truth |
| --- | --- | --- |
| Web | You intentionally cut a web release | `package.json` `version` (now `0.1.0`) |
| Android | Native shell, plugins, or `capacitor.config.ts` change and you ship an APK | `versionCode` / `versionName` in `android/app/build.gradle`, mirrored in `src/lib/appRelease.ts` (now `15` / `2.0.2`) |
| Docs | Any behavior, access, architecture, or strategy change | A bullet under Unreleased, below |

Web deploys do not bump the Android version. People already on 1.3 receive server and UI changes the moment Vercel finishes. They only need a new APK when the shell itself changes. The in-app banner compares `versionCode`, not the version name.

## How to record a change

Add bullets under **Unreleased** in the same change as the code. Present tense, one line, name the doc you updated. Do not mint a version number here.

When you actually bump `package.json` or the Android pair, move the relevant Unreleased bullets into a new section headed by that version and the date. Android notes in that section must match the `notes` array in `src/lib/appRelease.ts`, which is what the person installing the APK reads.

## Unreleased

- 1 Jan 2027 — Jarvis greeting changes with time of day and a few moments (weekend, Friday, New Year), not one fixed “What's up?”. Updated `docs/features.md`.
- 1 Jan 2027 — Hey Jarvis from the background opens the overlay and greets “What's up?”; two seconds of silence stops listening until a tap or another wake (APK `18` / `2.0.5`). Updated `docs/features.md` and `docs/tech.md`.
- 1 Jan 2027 — Jarvis voice: do not upload silence; Whisper no longer echoes “Transcribe in Devanagari” as a question. Updated `docs/features.md` and `docs/tech.md`.
- 1 Jan 2027 — Hey Jarvis on Android: on-device wake only (12+), manifest speech queries, adjacent phrase match, honest listening state, Keep listening tap notification, Profile Download voice (APK `17` / `2.0.4`). Updated `docs/features.md` and `docs/tech.md`.
- 1 Jan 2027 — Jarvis on Android speaks on Hey Jarvis and on replies (native TTS), hands off the mic before listening, and Hey Jarvis no longer ducks music or restarts like an on/off switch (APK `16` / `2.0.3`). Updated `docs/features.md` and `docs/tech.md`.
- 1 Jan 2027 — Jarvis overlay closes only with ✕, back, or the Jarvis button — not a tap on the page underneath. Updated `docs/features.md`.
- 1 Jan 2027 — Jarvis opens as a translucent overlay over the current screen so you can read both sides of the talk (live caption while listening). Updated `docs/features.md`.
- 1 Jan 2027 — Hey Jarvis mutes the Android listening chime, wakes only on Hey/Ok Jarvis (not other speech or partials), and does not reopen if already open (APK `15` / `2.0.2`). Updated `docs/features.md`.
- 1 Jan 2027 — Hey Jarvis starts SpeechRecognizer on the Android main thread so Profile can turn it on (APK `14` / `2.0.1`). Updated `docs/features.md`.
- 1 Jan 2027 — Admin **Jarvis chat** Free, Paid Grok, or Paid Claude (global); keys `PAID_GROK_API_KEY` / `PAID_CLAUDE_API_KEY`; Free stays Gemini then Groq. Updated `docs/tech.md`, `docs/access.md`, `docs/business.md`, and `/terms`.
- 1 Jan 2027 — Vault lists share PageHeader/tabs/sheets, confirm on destructive actions, `?id=` / `?section=` deep links from search, digest, SMS, and notifications; categories and locker rename; Jarvis `update_link`. Updated `docs/features.md` and `docs/crud-gaps.md`.
- 1 Jan 2027 — Project group chat is pinned between the app header and bottom bar so the composer stays visible; opening chat reloads the thread. Updated `docs/features.md`.
- 1 Jan 2027 — Project group chat opens as a full remaining-viewport room (compact header, date chips, in-bubble timestamps, pill composer); still no push. Updated `docs/features.md`.
- 1 Jan 2027 — Jarvis saves personal writes immediately; unclear tasks/notes are asked again (no 5s hold). Shared-group confirm unchanged. Updated `docs/features.md`.
- 1 Jan 2027 — Phone bottom bar is Home, Cards, Notes, Tasks, and Profile. Meetings and Expenses stay on Home. Updated `docs/features.md`.
- 1 Jan 2027 — Jarvis can answer from saved SMS (and the rest of the vault) but not Digi Locker files or cards. Updated `docs/features.md`, `docs/access.md`, `docs/tech.md`, and `/terms`.
- 1 Jan 2027 — Profile **Hey Jarvis** (off by default): This app or Android Keep listening; admin links sit above About. APK `15` / `2.0.2`. Updated `docs/features.md`, `docs/tech.md`, `docs/access.md`, and `/terms`.
- 1 Jan 2027 — Save from SMS: scrolling no longer opens a message; Select all; selection tray with Save / Remove. Updated `docs/features.md`.
- 1 Jan 2027 — In-app APK update refuses a file that is not newer than the installed app, and the banner re-checks on resume so a successful install hides it. Updated `docs/access.md`.
- 1 Jan 2027 — Jarvis: quieter phone voice (browser AEC/NS on the Whisper path), Android long-press **Ask Jarvis** shortcut (`com.allyouneed.app://jarvis`), daily cap 100 per user (APK `11` / `1.7.0`). Updated `docs/features.md`, `docs/tech.md`, `docs/access.md`, and `docs/business.md`.
- 28 Dec 2026 — `CAP_SERVER_URL` accepts `http://localhost` so a USB phone can run the Android app against the local dev server; published builds are unchanged. Updated `docs/tech.md`.
- 28 Dec 2026 — Save from SMS redesign: Inbox/Saved tabs, instant save to account (`SavedSms`), swipe + undo, optional convert from Saved. Updated `docs/features.md`, `docs/access.md`, and `docs/tech.md`.
- 28 Dec 2026 — Android Google sign-in uses the Play Services account sheet (ID token + `google-id-token`); `server.url` loads the live site so native plugins work (APK `10` / `1.6.3`). Updated `docs/features.md`, `docs/tech.md`, and `docs/access.md`.
- 28 Dec 2026 — Android allows navigation to the production host so the local shell can open the live site (APK `9` / `1.6.2`). Updated `docs/tech.md`.
- 28 Dec 2026 — Profile **Log out** closes the account sheet before confirm, clears the session via NextAuth when no other account remains, and lands on sign-in. Confirm/toasts render in a document portal for Android touch. Updated `docs/features.md`.
- 28 Dec 2026 — My Journey video draws the route by distance and holds the destination label until arrival, so cities are not marked before the traveler gets there. Updated `docs/features.md`.
- 28 Dec 2026 — My Journey 1x/2x/4x/8x speed applies to both replay and the downloaded MP4; the Save Video screen shows how long the clip will be. Updated `docs/features.md`, `docs/tech.md`.
- 28 Dec 2026 — My Journey uses a From → To date range (default: all dates in the file) for replay and video, no year buttons. IndexedDB schema v4. Updated `docs/features.md`, `docs/tech.md`.
- 28 Dec 2026 — My Journey reel matches the Astra reference more closely: tighter follow camera, gold date HUD, month timeline bar, gold traveler marker, named cities only, 1080p60 when the encoder allows. Updated `docs/features.md`, `docs/tech.md`.
- 28 Dec 2026 — My Journey reel export (NASA Blue Marble, progressive routes, city labels, zoom-out finale), GPS paths merged into trips, bundled city names, IndexedDB schema v3. Updated `docs/features.md`, `docs/tech.md`.
- 28 Dec 2026 — Tasks, projects, and workspace task/note composers share `QuickAdd`: list-style lead, collapsible due date, compact Private chip, labelled inputs. Updated `docs/features.md`.
- 28 Dec 2026 — My Journey draws the full route from one map source, paints routes on style load, parses Timeline once per file pick with year buttons and cancelable stages, merges duplicate trip/path lines, fixes km, bumps IndexedDB to schema v2, smooths playback outside React, and speeds video export (shared layers, zoom-out, solid readout backing, 720p fallback). Updated `docs/features.md`, `docs/tech.md`.
- 28 Dec 2026 — Large Timeline files parse in a Web Worker with path simplification; loading shows file size and progress copy. Updated `docs/tech.md`.
- 28 Dec 2026 — My Journey export guide includes a Web (Takeout) tab; same replay and video on desktop browsers. Updated `docs/features.md`.
- 28 Dec 2026 — My Journey (`/journey`): Timeline export guide, on-device parse and replay (MapLibre), optional Reel export (Mediabunny), Profile hide switch, IndexedDB cleared on sign-out. Updated `docs/features.md`, `docs/tech.md`, `docs/access.md`, `docs/strategy.md`, `src/lib/manual.ts`, and `/terms`.
- 12 Dec 2026 — Lint budget ratchet lowered to 328 total (deploy-ready unblocked). Updated `.lintbudget.json`.
- 12 Dec 2026 — Android in-app updates: Get the update downloads the published APK and opens the installer without Chrome (APK 1.6+); versioned APK URL and no-store header; `/download` install copy fixed. Updated `docs/features.md`, `docs/tech.md`, and `docs/access.md`.
- 12 Dec 2026 — Lighter offline snapshots (50 MB cap, field allowlists) plus Digi Locker names/links in the cold-start viewer — not Drive file bytes. Updated `docs/features.md`, `docs/tech.md`, `docs/access.md`, and `/terms`.
- 12 Dec 2026 — Android offline personal lists: last-loaded cards, notes, tasks, expenses, and links on the phone (read-only cold start via `capacitor-web/offline.html`; web uses IndexedDB while a tab is open). APK `7` / `1.6`. Updated `docs/features.md`, `docs/tech.md`, `docs/access.md`, and `/terms`.
- 12 Dec 2026 — Android Google sign-in after logout stays in the Custom Tab handoff (no WebView OAuth fallback to Chrome); return uses an Android intent URL and `/auth/native/done`. Updated `docs/tech.md`.
- 12 Dec 2026 — Save from SMS: dedicated native permission request (`requestSmsAccess`) so Allow SMS access opens the system prompt. Updated `docs/tech.md`.
- 12 Dec 2026 — Save from SMS: tap-to-allow permission, app settings shortcut, sturdier inbox read on Android (APK 1.5). Updated `docs/features.md`, `docs/access.md`, and `docs/tech.md`.
- 12 Dec 2026 — The phone bottom bar puts Cards where Links used to be; Links stays on Home and the desktop rail. Updated `docs/features.md`.
- 12 Dec 2026 — Every card in the `/cards` list shares one 1.62:1 tile; driving licence and the other ID types pack name, number, and details into that face instead of using a taller tile. Updated `docs/features.md`.
- 12 Dec 2026 — Government ID card faces use official-style layouts (emblem and field labels only, no photo or signature placeholders). Updated `docs/features.md`.
- 12 Dec 2026 — Driving licence cards add relation, blood group, issue date, and address fields. Updated `docs/features.md`.
- 12 Dec 2026 — Profile Features can hide Import like Expenses, Meetings, Projects, and Cards. Updated `docs/features.md` and `docs/access.md`.
- 12 Dec 2026 — Cards adds driving licence and passport types in the New card picker. Updated `docs/features.md`.
- 16 Nov 2026 — Opening a card shows the card beside its fields. Updated `docs/features.md`.
- 16 Nov 2026 — The cards list has no name under each card. An eye and a copy icon sit on the card. Updated `docs/features.md`.
- 16 Nov 2026 — The run-suite skill runs typecheck, both test projects, and the lint budget, then lists each failure. Updated `docs/tech.md`.
- 16 Nov 2026 — Under each card, the name, the eye, and Copy sit in one bordered row. The eye shows the number on that card. Updated `docs/features.md`.
- 16 Nov 2026 — Cards in a row are the same size, and the name and Copy sit on one line under each card. Updated `docs/features.md`.
- 16 Nov 2026 — `npm run suite` is the check before a production deploy: typecheck, backend tests, frontend tests, and the lint budget. Updated `docs/tech.md`.
- 16 Nov 2026 — On a computer, a card edit shows the card beside the photo buttons, and the fields in two columns. Updated `docs/features.md`.
- 16 Nov 2026 — On a computer, form popups use the width of the screen and keep Save in view. Phones keep the narrow dialog and the bottom sheet.
- 16 Nov 2026 — View uploaded images opens the pictures chosen for a card, then closes. They are not left on the form and they are not saved. Updated `docs/features.md`.
- 16 Nov 2026 — From files on a card takes up to 2 pictures, one for each side. The second side fills only empty fields. Updated `docs/features.md`.
- 16 Nov 2026 — A card photo is enlarged and sharpened on the device before it is read, so the number and the other fields come through. Updated `docs/features.md` and `docs/tech.md`.
- 16 Nov 2026 — Take a photo on a card opens the camera, including on a computer. Updated `docs/features.md`.
- 16 Nov 2026 — A card photo can be taken with the camera or chosen from files. Updated `docs/features.md`.
- 16 Nov 2026 — A card can be filled from a photo. The picture is read on the device and is not saved. Updated `docs/features.md` and `docs/tech.md`.
- 16 Nov 2026 — The nav highlights the page you opened on the first paint, instead of hydrating as Home and rebuilding. Updated `docs/tech.md`.
- 16 Nov 2026 — The cards list fills the row: several cards across on a wide screen, one across on a phone. Updated `docs/features.md`.
- 16 Nov 2026 — The CVV on a payment card stays masked until the eye is tapped, the same control that reveals the full number. Updated `docs/features.md`.
- 16 Nov 2026 — A payment card is marked credit or debit. Every card stays on the account: there is no group picker, and a project does not list cards. Updated `docs/features.md`, `docs/tech.md`, and `docs/access.md`.
- 16 Nov 2026 — A payment card picks its bank from a list, shows the CVV on the card picture next to the number, and inserts the slash in the expiry while typing. Updated `docs/features.md`.
- 16 Nov 2026 — Cards draw themselves. A payment card uses the bank colour, chip, and network mark; Aadhaar uses the government-card layout, with an optional gender line. The number on the picture stays at the last 4 until the eye is tapped. Updated `docs/features.md`.
- 16 Nov 2026 — Cards (`/cards`): save a credit or debit card, Aadhaar, PAN, voter ID, or a custom card and copy any field. Optional Private Safe. A card stays on the account. Profile can hide the screen; it stays on unless turned off. Jarvis is not given the numbers. Updated `docs/features.md`, `docs/tech.md`, and `docs/access.md`.
- 16 Nov 2026 — Profile can hide Expenses, Meetings, and Projects. The screens and new-item paths go away; existing records stay. Updated `docs/features.md` and `docs/access.md`.
- 24 Oct 2026 — Notes: divider and table in the editor; Jarvis builds checklists (with dividers), tables, and dividers in note bodies. Updated `docs/features.md`.
- 24 Oct 2026 — Notes checklists behave like Google Keep: boxes on the grid, tick in read view, strikethrough when done, Enter adds a row in edit. Updated `docs/features.md`.
- 24 Oct 2026 — Android Save from SMS (`/sms-inbox`): optional classic SMS inbox, pick messages to save as notes, tasks, or expenses. Updated `docs/features.md`, `docs/access.md`, and `docs/tech.md`.
- 24 Oct 2026 — Note formatting tools keep bold, lists, color, and checklist ticks, including after a phone tap. Updated `docs/features.md`.
- 24 Oct 2026 — Android app id and deep-link scheme are now `com.allyouneed.app` (removed `com.swaraj` segment). Updated `docs/tech.md` and `docs/README.md`.
- 24 Oct 2026 — Renamed SaveMyLink references to AllYouNeed. Updated `docs/tech.md` and `docs/README.md`.
- 24 Oct 2026 — Admins can read the product docs in the app at `/admin/docs`. Updated `docs/features.md` and `docs/access.md`.
- 24 Oct 2026 — Notes open in read view with optional edit; group, privacy, and card color live in a note options sheet. Updated `docs/features.md`.
- 24 Oct 2026 — Documentation baseline. Added `docs/` (features, tech, strategy, business, access, this log) and the Cursor and Claude rules that keep it current. No product behavior change.

## Android 1.3 (versionCode 4)

Shipped in the app as the published APK. User-facing notes from `src/lib/appRelease.ts`:

- Sign in with Google without leaving the app.
- Downloads and shared links open properly instead of doing nothing.
- Reminders ask for permission again if you said no the first time.
- Installing over an older copy no longer fails.

## Web 0.1.0

npm version as of the 24 Oct 2026 doc baseline. There is no older changelog in the repo. Product history before this file is the narrative in `DECISION.md` (last updated 30 Aug 2026) and the ops log in `ANDROID.md`.

Known drift at the baseline, recorded so the next edit does not "fix" the docs back to the stale story:

- `README.md` still documents S3. Uploads go to Google Drive.
- `.claude/TEAM_BRIEF.md` still says S3, `middleware.ts`, and a smaller API surface.
- `DECISION.md` still marks Private Safe-everywhere and the Drive move as in build. Both are in the code. Chat-attachment bytes left behind in Drive on project delete were still an open leak on 30 Aug 2026; check `src/lib/projectContent.ts` before calling that fixed.
- `DECISION.md` says Google sign-in inside the Android app is broken. version 1.3 shipped Custom Tab sign-in.
