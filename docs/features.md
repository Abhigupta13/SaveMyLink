# Features

Snapshot: 24 October 2026. Routes live under `src/app/`. Almost every mutation is a server action in `src/actions/`, not a REST endpoint.

Signed-out visitors see the landing page. Signed-in people land on Home. Global chrome (`src/app/layout.tsx`) includes the top nav, Jarvis, the spotlight tour, Android listeners (share intent, native auth, back button, network gate, reminders), and the Drive-connect result.

## Home and onboarding

- **Landing** (`/`, signed out). Pitch on the page: "Record everything. Chase nobody." Tabs walk Meetings, Tasks, Jarvis, Save anything, and Project groups. Loop shown: record, read the room, confirm, chase. Copy lives in `src/components/LandingPage.tsx`.
- **Home** (`/`, signed in). Vault tiles, Getting Started checklist (`src/lib/intro.ts`), punctuality score, a short weekly digest, notifications, and an update banner when the installed APK is behind `src/lib/appRelease.ts`. **Get the update** (APK 1.6+) downloads and opens the system installer inside the app; older APKs fall back to the versioned `/app-debug.apk` link. On a phone, the bottom bar is Home, Cards, Notes, Tasks, and Profile; everything else is a tile here (including Meetings, Expenses, and **My Journey**).
- **Spotlight tour** (`src/components/Tour.tsx`). MOM-first. Can be started from `/your-data`.
- **Sample meeting.** Offered to a new account, never created unasked (`src/actions/intro.ts`).

## My Journey

- **My Journey** (`/journey`). Signed-in only. Works on the web and in the Android app. A short guide explains Timeline export on **web** (Google Takeout), Android, or iPhone, then pick the JSON or ZIP on this device. Large files are read and parsed once in a Web Worker; changing dates or home/work only rebuilds the route. The raw export is not stored on the server; a cleaned route (trips, legs, stops, km) is kept in IndexedDB per user (schema v4; re-pick your file after an upgrade) and cleared on sign-out or account switch. Replay forward, backward, or on autoplay on a satellite or street map (MapLibre; tiles from EOX Sentinel Cloudless 2016 or OpenFreeMap). Loading shows the stage and **Cancel**. Default range is every date in the file; Options and Save Video have From → To (and All dates). Home and work visits are hidden by default. GPS path segments attach to the trip they belong to; trip distance does not double-count. City names use a bundled on-device place list. Replay speed (1x / 2x / 4x / 8x) is the same for watching and the MP4 (1x is a 60-second follow plus a short zoom-out; default 2x is about 34 seconds). **Save Video** renders a vertical reel-style MP4 at that speed: NASA Blue Marble map, camera follows the traveler (long-haul lines may run off-frame), progressive neon routes that stop at the traveler, named city labels that appear on arrival, a gold glowing marker, gold date HUD, month timeline bar, then a zoom-out to the selected range (no music). Default title **My Travel Timeline**. Preview still before export. Mediabunny H.264; prefers 1080×1920 at 60 fps, then 30 fps, then 720×1280. On the web it downloads; in the Android app it can share from cache. Profile can hide this screen (`journey` in `hiddenFeatures`).

## Capture

- **Links** (`/links`). Save a URL, auto-file by domain into a category, tags, favourites, private flag, Open Graph title and image, dead-link flag. Dead links are marked by `scripts/check-dead-links.js` (intended weekly cron). Categories can be renamed or deleted (links uncategorize). Edit/delete in a sheet; search, digest, and SMS convert open the in-app card via `?id=`.
- **Import** (`/import`). Paste or CSV of URLs. Profile can hide this screen. Your saved links stay, and turning it back on shows Import again.
- **Android share sheet.** A share from another app opens `/links?add=1&url=…`, or stashes the URL until sign-in (`src/lib/shareIntent.ts`).
- **Capture** (`/capture`). A URL redirects into add-link. Anything else opens a quick note.
- **Save from SMS** (`/sms-inbox`). **Inbox** tab (Android app): tap **Allow SMS access** for `READ_SMS` when prompted; lists classic SMS on the device (not RCS). Swipe **right** (green) or tap **Save** to store the message in your account immediately — no note/task/expense picker. Swipe **left** (red) removes it from the Inbox list only (it stays in the phone SMS app). Scrolling the list does not open a message. **Select** for bulk save or remove; **Select all** picks every visible row. **Saved** tab: messages stored in your account (web and APK). Open one to copy, set Private Safe, delete, or **Convert** to a note, task, or expense (optional; the saved SMS stays). Jarvis can answer from saved messages (not the phone inbox). Nothing is uploaded until you save. Profile links here for everyone; reading the phone inbox needs the APK. Sideload: **Allow restricted settings** if SMS does not appear. Denied: share into `/capture`. Local dev inbox: `http://localhost:3000/sms-inbox?smsMock=1`.
- **Search** (`/search`). One search across links, notes, tasks, meetings, cards, expenses, contacts, Digi Locker names, and groups the person can see. Rows open the matching vault screen with `?id=` (notes include `project=` when shared).
- **Digest** (`/digest`, and a short copy on Home). "Needs attention" and "saved this week". Both screens use `src/lib/digest.ts` and `DigestSections.tsx` so they cannot drift apart; rows use the same in-app deep links as Search.

## Meetings (the product)

`/mom` and the recorder inside a project workspace. Profile can hide Meetings. Existing minutes and the tasks they already created stay. While it is hidden, the recorder is not offered inside a group either, and the sample meeting is not offered.

1. Record or upload audio.
2. Transcribe. Order: the user's Sarvam key or an admin grant (paid Hindi/Hinglish) when that path is available; otherwise Gemini audio; Groq Whisper as the floor. See [access.md](access.md) for who gets Sarvam.
3. Gemini writes a summary and candidate tasks and notes.
4. The person confirms. Nothing becomes a real task until they do.
5. Confirmed tasks and notes keep a `momId`. Deleting a meeting shows what it produced and defaults to keeping that work.

Engineering rule from `DECISION.md`: do not regress this loop. Changes near `src/actions/mom.ts`, the extraction prompt, `src/components/MomSection.tsx`, or task creation need a real recording before they ship.

## Tasks

`/tasks`, and the task list inside a project.

- **Add task** uses the shared quick-add composer (`src/components/QuickAdd.tsx`): a checkbox-style row like the list, an optional **Due date** chip that opens `datetime-local`, reminder inline after a date is set, assignees on their own line in a group, and a **Private** chip on personal tasks. View-only members see a short notice instead of the form.
- Due date, reminder schedule (default about 85% of the way to the due date; overridable per task and as a profile default), several assignees, link back to a meeting or a saved link.
- Assignee by email works before that person has an account. The task is claimed when they sign up with that address.
- The assignee marks the work done. An owner signs off. Unticking clears the sign-off.
- Android local notifications fire the reminders (`ReminderBootstrap`, exact alarms). There is no web push.
- Removing someone from a group removes them from that group's tasks (`src/lib/dropAssignee.ts`). The task stays. If nobody is left, it shows in **Needs an owner**.

## Project groups

`/projects` and `/projects/[id]`. A project is the only way to share. Personal records have no `projectId` and stay with their creator. Profile can hide Projects. Groups, and the tasks and notes already in them, stay. A direct link shows that the screen is off. Tasks and notes still list that work on their own screens.

Workspace sections: Meetings, All tasks, Notes, Chat, People, What changed, Files, About. Owners can rename, invite, change roles, export PDF (`/projects/[id]/print`), and delete. Only the creator can delete the group.

- **Chat.** One room per group. Opening **Chat** fills the remaining viewport like a messaging app: group name header, date chips, left/right bubbles with in-bubble time, pill composer at the bottom. `@person`, `/task`, `/mom`, `/note` are stored references, not plain text. Viewers may post (`canChat` in `src/lib/scope.ts`). The UI says chat does not ring a phone: there is no push. Polls while the room is open.
- **Activity.** Writes append an `Event`. The group shows **What changed**. History was not backfilled.
- **New group** on `/projects` and **notes in the group** use the same quick-add shell (folder or sticky-note lead, title, optional body, footer actions).

Roles and the Private Safe rule are in [access.md](access.md).

## Notes, files, expenses, contacts

- **Notes** (`/notes`). Keep-style grid: tap a note to read the full text; edit when you want. The formatting bar (bold, italic, underline, lists, checklist, divider, table, text color) keeps the selection, including on a phone, and the saved HTML keeps that formatting. Checklist rows show real boxes on the grid and in read view — tap to tick without opening edit; checked lines strike through like Keep. In edit, Enter adds another checklist row. **Jarvis** can create note checklists (with a divider before and after the list), tables, and dividers — from HTML or from plain bullet / markdown table text. Pin, attachments, PDF text extraction, group and Private Safe options in a note options sheet, optional meeting link.
- **Cards** (`/cards`). Credit and debit cards, Aadhaar, PAN, voter ID, driving licence, passport, or a custom card with your own fields. Take a photo opens the camera. From files takes up to 2 pictures already saved, one for each side. The fields fill in for a check before saving. Each picture is enlarged and sharpened on this device, then read. Tap View uploaded images to open them, and tap away to close them. The pictures are not saved. A second side fills only the fields that are still empty. The list fills the row: as many cards across as the width allows, and one across on a phone. Every card in a row is the same size and proportion, with each type's fields packed into that tile. An eye and a copy icon sit on the card. The eye shows the number. There is no name under the card. Opening a card shows it beside its fields on a computer. On a computer, the edit sheet puts the card beside the photo buttons, and the fields in two columns. A payment card is marked credit or debit. Each one is drawn as a card: a payment card takes the bank colour, a chip, and the network mark from the number; Each government ID is drawn to echo the real card layout (emblem, labels, and colours). A driving licence has the usual name, licence number, son/daughter/wife of, blood group, issue and validity dates, and address. The number on the picture stays at the last 4 until the eye is tapped. The CVV sits on that same picture, in the same type, and stays masked until that same eye is tapped. The bank is chosen from a list, and the expiry gains its slash as you type. Tap a field, or the Copy button, and that value is on the clipboard. Secret fields stay masked until the eye on that row is tapped. A card stays on your account. It is never filed into a group, and it can sit in the Private Safe. Jarvis is never given the values. Profile can hide this screen. The cards stay, and turning it back on shows them again.
- **Digi Locker** (`/d-locker`). Personal and group documents. Jarvis cannot read these files.
- **Files** live in the uploader's Google Drive under `ALL-YOU-NEED/{personal, digilocker, <group>}`. No Drive connected means no upload. Reads go through `/api/files`. Detail in [tech.md](tech.md).
- **Expenses** (`/expenses`). Personal ledger: spend and investment, categories, import, receipt extract, private flag. Amounts are shown in INR. Profile can hide this screen. The ledger stays, and turning it back on shows it again. While it is hidden, Save from SMS does not offer Expense and Jarvis will not log a new one.
- **Contacts** (`/contacts`). Address book. People from projects show up. Invite email is offered, never sent automatically, and only to an address already saved as the caller's contact.

## Jarvis

Floating assistant (`JarvisWidget`) on signed-in screens except auth and the suspended page. Tap Jarvis or say Hey Jarvis and a translucent overlay covers the current screen (the page stays visible underneath). You and Jarvis’s words show as the conversation while you talk — including a live caption of what you are saying. Close with ✕, the Android back button, or the Jarvis button again — not by tapping the page underneath.

- Answers from the person's own records (local retrieval, then the model): links, notes, tasks, projects, meetings, contacts, expenses, and messages saved from SMS. Not Digi Locker files. Not cards.
- Can save a link, navigate, and create or update records. Cannot open, quote, or delete Digi Locker files or cards.
- Personal creates and updates save as soon as Jarvis understands them (titles and bodies are cleaned up from speech). If a task or note still does not make sense, Jarvis asks again and does not save it. Writes that touch a shared project still ask on screen first. The shared confirm step can be turned off in Profile (`jarvisConfirmShared`, default on).
- "How do I…?" loads the in-app manual (`src/lib/manual.ts`) only for those questions.
- Voice questions are transcribed, then answered. On the Android app, Jarvis speaks with the phone’s own speech engine and listens through the microphone only after wake listening has fully stopped. After a greeting or answer, two seconds of silence stops the mic until you tap the mic or say Hey Jarvis again. On the phone app, the mic uses echo cancellation and noise suppression, and a clip is uploaded only after about a quarter-second of real speech (silence, close, or a silent mic tap is discarded). Whisper hallucinations such as “Transcribe in Devanagari” are dropped and do not spend a question.
- One hundred questions per person per calendar day in their timezone (a fuse against runaway loops). Admins are exempt. Everyone still shares the founder’s free Gemini and Groq keys — when that shared pool is empty, the message says so.
- **Hey Jarvis** (off by default). In Profile **Features**, turn it on and choose **This app** (web or APK — listens only while you are on screen) or **Keep listening** (Android APK only — a foreground notification with **Stop**; needs notification permission on Android 13+). The assistant opens when you tap Jarvis or say **Hey Jarvis** / **Ok Jarvis** — not from other speech — greets with a short line that changes with time of day and a few moments (weekend, Friday, New Year), then listens. Two seconds of silence stops listening until a tap or another Hey Jarvis. On Android **12+**, wake uses **on-device** speech only (APK 2.0.4+); Profile shows if the English voice model is missing and offers **Download voice**. **Keep listening** brings the overlay up from another app (APK 2.0.5+). Wake audio is not sent for transcription. Android does not duck music or play the listening chime on each restart (APK 2.0.3+). Nothing listens while the app is force-stopped. Older Android can still tap Jarvis; wake needs Android 12+.
- On Android, long-press the app icon and tap **Ask Jarvis** to open the assistant already listening (without turning on Hey Jarvis).
- While Private Safe is locked, Jarvis does not see private personal content. Jarvis never receives card numbers or Digi Locker file contents, even when the safe is open.

## Profile, privacy pages, admin

- **Profile** (`/profile`). Theme, column layout, Private Safe PIN, Google Drive connect, Sarvam key, Jarvis confirm toggle, reminder default, share-the-app (points at `/download`), account switcher, feedback, delete account. **Features** turns Expenses, Meetings, Projects, Cards, Import, and **Hey Jarvis** off or back on. Screen toggles hide routes and creation paths; nothing already saved is deleted. Cards and Import stay on unless that person turns them off. Admins see **Admin** and **Product docs** just above **About**, not under the account header.
- **Your data** (`/your-data`). Plain explanation plus counts of what you filed into each group. Counts only — no titles or bodies. Starts the tour.
- **Terms** (`/terms`, public). Says the operator can read stored content, the PIN is not encryption, files sit in the user's Google Drive, which AI providers are used, and that a deleted account's name, email, and role are kept 90 days.
- **Notifications** (`/notifications`). In-app feed for group activity and messages. Not a push channel.
- **Download** (`/download`, public). QR and the debug APK, with the sideload warnings named before Android shows them.
- **Admin** (`/admin`). Counts, the meeting-to-task funnel, feedback, and user actions (grant Sarvam, suspend, delete). No note bodies, titles, or transcripts. `/feedback-inbox` is the same feedback data.
- **Product docs** (`/admin/docs`). Founders only. Renders this `docs/` folder in the app: one page per file, with that file's sections beside it. Profile and the admin dashboard both link here. The markdown files stay the source; the page does not keep a second copy.
- **Suspended** (`/suspended`, public). Shown when an admin has suspended the account.
- **Sarvam key guide** (`/sarvam-key`). How to bring your own key and that Sarvam bills that person.

## Account

- Sign up, sign in, forgot password (`/auth/*`). Email and password, or Google when configured.
- Email verification is a 6-digit code, 10 minutes, 5 attempts. It gates **shared** project access, not sign-in and not projects you created. A password reset counts as verification. A later signup that proves the inbox takes over an unverified account at that address.
- Several signed-in accounts can be parked and switched (`src/actions/accounts.ts`). Tap your name on Profile to open the account sheet; **Log out** asks for confirmation, switches to another parked account when one exists, or clears the session and opens sign-in when this was the last account on the device.
- Delete account is on Profile: re-auth, and the PIN if one is set. Content is removed. Name, email, and role are retained 90 days, then purged. If you created a group, it transfers to the oldest co-owner, else the oldest member is promoted, else the group is deleted with a warning.

## Android shell

Capacitor loads the deployed site. Native pieces: share-to-save, SMS inbox picker (`SmsInbox` plugin), in-app APK updates (`AppUpdate` plugin, from 1.6), in-app Google account picker for sign-in (Play Services; Custom Tab fallback and Custom Tab for Drive consent), file download handling, local notifications, back button, offline banner (not a full-screen block). **Offline lists (APK 1.6+):** while you are online, the app overwrites one slim on-device copy per list (cards, notes, tasks, expenses, links, Digi Locker **names and URLs only** — not file bytes) in `@capacitor/filesystem`, capped at **50 MB** total for that snapshot. Opened Digi Locker **files** use a separate cache when you preview them in-app. With data off, `capacitor-web/index.html` opens a bundled read-only viewer when a snapshot exists; otherwise you see the no-network screen. Private Safe items need a successful PIN unlock online once so the device can verify offline. Sign-out removes the snapshot. `/download` serves `public/app-debug.apk` with a no-store cache header and a versioned `?v=versionCode` link from the banner. The update banner compares installed `versionCode` with `LATEST` in `src/lib/appRelease.ts`.
