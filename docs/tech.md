# Technical architecture

Snapshot: 24 October 2026. Package `allyouneed` at `0.1.0`.

## Stack

| Piece | Choice |
| --- | --- |
| App | Next.js 16.2.2, App Router, React 19.2.4, TypeScript strict (`@/*` → `src/*`) |
| Style | Tailwind CSS v4 |
| Data | MongoDB via Mongoose 9.3.3. Connection cached in `src/lib/mongodb.ts` |
| Auth | NextAuth 4.24 (`src/lib/auth.ts`) |
| Files | The user's Google Drive (`src/lib/storage.ts`). Not S3 |
| Email | Nodemailer (`src/lib/mailer.ts`). If SMTP is unset, the message is logged |
| AI | Gemini (chat, MOM audio, receipt extract), Groq (fallback chat, Whisper), optional paid xAI Grok or Anthropic Claude for Jarvis chat only, Sarvam (optional paid speech-to-text) |
| Phone | Capacitor 8. WebView loads the hosted site. App id `com.allyouneed.app`. Offline list snapshots (50 MB cap, allowlisted fields, kinds include `locker` metadata only): `src/lib/offlineSnapshot.ts` + `offlineSnapshotBudget.ts`; Android `@capacitor/filesystem` (`Directory.Data`); web fallback IndexedDB. Opened file bytes: `src/lib/offlineFileCache.ts`. Cold start viewer: `capacitor-web/offline.html`. Optional **Hey Jarvis**: phrase match in `src/lib/heyJarvis.ts` (mirrored in `HeyJarvisMatcher.java`); web uses Web Speech while the tab is visible; Android 12+ uses on-device `SpeechRecognizer` only (`HeyJarvisListen`, `HeyJarvisPlugin`, `HeyJarvisService`) with manifest `<queries>` for `RecognitionService` — wake audio is not sent to Groq. Model download via `downloadWakeModel`; background wake starts `MainActivity` with `com.allyouneed.app://jarvis` (full-screen intent fallback) when Keep listening is on. Jarvis speech on Android uses `TextToSpeech` in `HeyJarvisPlugin`; conversation audio uses Groq Whisper via `recordOnce` in `JarvisWidget.tsx`. |
| Maps (My Journey) | MapLibre GL 6 (`maplibre-gl`), worker copied to `public/maplibre/` on `predev` / `prebuild` (`scripts/copy-maplibre-worker.mjs`). Raster satellite tiles (EOX) or OpenFreeMap street style. Logic in `src/lib/journey/` |
| Video (My Journey) | Mediabunny encodes H.264 from a canvas on the device (`src/lib/journey/exportVideo.ts`). No server upload |
| Timeline ZIP | `fflate` unpacks a phone export ZIP client-side (`src/lib/journey/readTimelineFile.ts`) |
| Timeline parse | All exports parse once in `parse.worker.ts` (file read, ZIP unpack, JSON). `clean.ts` merges overlapping GPS paths into activities, groups legs into trips, and labels cities from `src/data/journey-cities.json`. Player map: one GeoJSON source (`routeLayers.ts`). Video export: `blueMarbleVideoStyle()` (NASA GIBS WMTS) + bundled `public/journey/rivers.geojson`; routes, gold marker, city labels, HUD, and timeline bar are drawn on canvas via `videoScene.ts` / `videoTiming.ts`. Camera stays tight on the traveler during follow, then eases to the selected range. Length follows the chosen replay speed (`videoTimingForSpeed`). Prefers 1080p60. From→to range defaults to the whole file (`spanInTimeline`). IndexedDB schema version 4; older rows are ignored |
| Host | Vercel, region `bom1` (`vercel.json`). Canonical origin `https://allyouneedvault.vercel.app` |

Card photos are enlarged and sharpened in the browser, then read with Tesseract.js (`src/lib/readCardImage.ts`, parsed in `src/lib/cardScan.ts`). The picture is not uploaded and is not sent to Gemini.

Next 16 renamed middleware to proxy. The session gate is `src/proxy.ts`. Which paths skip the session lives in `src/lib/sessionGate.ts`. It also sets `x-pathname` to the request path so the nav's first paint matches the page that was opened. Read `node_modules/next/dist/docs/` before using a Next API this codebase has not already used. `AGENTS.md` calls that out.

Server Actions are the API. `'use server'` modules live in `src/actions/`. REST is only auth, native handoff, Drive OAuth, and the file proxy.

`src/lib/models/registry.ts` recompiles a Mongoose model in dev when its schema object changes.

`next.config.ts` externalizes `pdf-parse` / `pdfjs-dist`, sets server-action body limit to 30mb (meeting audio), and sets download headers for `public/app-debug.apk` (`Content-Disposition`, `application/vnd.android.package-archive`, `Cache-Control: no-store`). `publishedApkUrl()` in `src/lib/appRelease.ts` appends `?v=versionCode` for cache busting.

## Layout

```
src/actions/     server actions — the trust boundary
src/app/         pages and the few API routes
src/components/  UI, auth screens, Capacitor listeners
src/lib/         models, auth, access rules, Drive, AI, mail
src/proxy.ts     session gate
android/         Capacitor Android project
tests/backend/   Vitest server project: session gate, safe cookie, auth rules, frozen self-check
tests/frontend/  Vitest client project: forms, cards, nav, expenses, caches
tests/unit/      Older Vitest cases. Each file belongs to one of the two projects above.
scripts/         dev wrapper, dead-link cron, self-check, Atlas migrate
```

## Request path

```mermaid
flowchart TB
  browser[Browser]
  apk[Android WebView]
  proxy[src/proxy.ts]
  pages[Pages]
  actions[Server actions]
  api[API routes]
  mongo[(MongoDB)]
  drive[(Google Drive)]
  gemini[Gemini]
  groq[Groq]
  sarvam[Sarvam]

  browser --> proxy
  apk --> proxy
  proxy --> pages
  pages --> actions
  pages --> api
  actions --> mongo
  actions --> drive
  actions --> gemini
  actions --> groq
  actions --> sarvam
  api --> mongo
  api --> drive
```

## Data model

All schemas are in `src/lib/models/`.

| Model | Role |
| --- | --- |
| User | Account, verification, PIN, Drive token, Sarvam key, Jarvis day-count, suspension, deletion |
| Project | `ownerId` creator, plus `ownerEmails`, `memberEmails`, `viewerEmails` |
| Link, Category | Saved URLs and domain rules. Private flag is personal |
| Task | Assignees, due date, reminder, sign-off, optional `projectId` and `momId` |
| Note | Body and attachments. Optional project and meeting |
| Document | Digi Locker file or link |
| Mom | Audio, transcript, summary, candidates, which engine ran |
| Message, ChatRead | Group chat and read cursor |
| Event | Activity trail for a group |
| Expense | Personal money row. Optional receipt document |
| Card | Payment or ID card. Nickname plus fields. Personal only. Private flag is personal |
| Contact | Address book |
| Suggestion | Feedback, including screenshot metadata |
| JarvisSession | Assistant transcript per user |
| AppSettings | Singleton `_id: app` — global Jarvis chat mode (`jarvisPaid`: `grok` \| `claude`; legacy `jarvisPaidGrok`) |
| NativeAuthCode | One-time code for Android Google sign-in. TTL index |

Personal rows are owned by `userId` and have no `projectId`. Shared rows carry `projectId`. A row with a `projectId` cannot be private (`src/lib/privacy.ts`).

## Server actions

| Module | Does |
| --- | --- |
| `auth.ts` | Register, reset password, email code |
| `account.ts`, `accounts.ts` | Delete account; park and switch accounts |
| `pin.ts` | Private Safe PIN |
| `link.ts`, `category.ts` | Links and categories |
| `note.ts`, `document.ts` | Notes and Digi Locker |
| `task.ts`, `project.ts` | Tasks, groups, members, workspace bundle |
| `message.ts` | Group chat |
| `mom.ts` | Upload, transcribe, extract, confirm, delete |
| `jarvis.ts` | Ask, confirmed writes, voice, sessions |
| `expense.ts` | Ledger and receipt extract |
| `card.ts` | Cards: save, update, delete. Search gets a last-4, not the number. A card is never filed into a project |
| `contact.ts` | Contacts and the optional invite |
| `drive.ts` | Drive status and disconnect |
| `search.ts`, `notifications.ts` | Search and the in-app feed |
| `admin.ts`, `suggestion.ts` | Admin user actions and feedback |
| `sarvamKey.ts` | User's own Sarvam key |
| `intro.ts`, `visibility.ts` | Onboarding flags and the first-share notice |

## HTTP routes

| Path | Role |
| --- | --- |
| `/api/auth/[...nextauth]` | NextAuth |
| `/api/auth/native/handoff` | WebView mints a signed statement for Drive consent in a Custom Tab with no session |
| `/auth/native/done` | Android Custom Tab finishes Google sign-in, mints a one-time code, intent-URL back into the app (`/api/auth/native/done` redirects here) |
| `/api/drive/connect`, `/api/drive/callback` | Drive OAuth. Public at the proxy because the Custom Tab has no session cookie. Each route checks a session or a signed handoff |
| `/api/files/[...key]` | Streams a file from the owner's Drive after an auth and ownership check |

## Files

`src/lib/storage.ts` is the only upload path. Bytes go to the uploader's Drive. Folder tree: `ALL-YOU-NEED / personal | digilocker | <group name>`. A group folder wins over the tab the upload started from.

- Upload cap in app code: 4MB (`MAX_UPLOAD_BYTES`), because the serverless body limit is about 4.5MB. Meeting audio is a server action and uses the 30MB action limit instead.
- No Drive connected: upload is refused. There is no S3 and no `public/uploads` fallback.
- Teammates read through `/api/files`, so a password account still works. A Drive reader grant is best-effort and is not required.
- Removing someone from a group ends app access immediately. Their Drive copy is not revoked. That is disclosed on purpose.
- Feedback screenshots go to an admin Drive (`FEEDBACK_DRIVE_EMAIL`) so a report works with no Drive of their own.
- `@aws-sdk/client-s3` is still in `package.json` and is unused by `src/`. Do not document or wire a new S3 path.

The server stores a Drive refresh token, so "files live in your Drive" is not "we cannot read them".

## AI call path

- **Gemini** — Jarvis and MOM extraction (`src/lib/llm.ts`), MOM audio up to the size Gemini accepts (`src/lib/geminiAudio.ts`), expense receipts (`src/lib/expenseExtract.ts`). Model from `GEMINI_MODEL`, default `gemini-3.6-flash`.
- **Groq** — chat fallback, Whisper for MOM when Gemini audio is not the path, Jarvis voice transcription.
- **Paid Jarvis (admin)** — Global choice on `/admin`: **Free** (Gemini then Groq), **Paid Grok** (`PAID_GROK_API_KEY` → `api.x.ai`, default model `grok-4.3`), or **Paid Claude** (`PAID_CLAUDE_API_KEY` → Anthropic Messages API, default `claude-haiku-5-5`). Paid failure falls back to Gemini then Groq. Not Cursor dashboard keys. MOM extract and receipts stay on Gemini/Groq.
- **Sarvam** — batch speech-to-text for Hindi and Hinglish when the user has a key or an admin grant (`src/lib/sarvam.ts`).
- **Jarvis cap** — `JARVIS_DAILY_LIMIT = 100` in `src/lib/jarvisLimit.ts`, counted in the asker's timezone (`Asia/Kolkata` if unknown). The shared Gemini/Groq free keys are the real ceiling.
- **Jarvis mic (Whisper path)** — `src/lib/jarvisMic.ts`: `getUserMedia` with echo cancellation, noise suppression, and auto-gain; high-pass before MediaRecorder; VAD needs ~250 ms of voiced frames (`JarvisWidget.tsx` `recordOnce`). Groq Whisper (`transcribeQuestion`) uses a short hint, `temperature=0`, `verbose_json`; `src/lib/whisperText.ts` drops no-speech segments and prompt-echo lines. Web Speech path unchanged (browser-owned NS).
- Wall-clock times from the model are anchored in the asker's zone in `src/lib/time.ts`. Display is 12-hour.

## Auth implementation

Providers in `src/lib/auth.ts`: Google (only if the client id and secret exist), email/password (bcrypt), and `native-handoff` (not shown in the UI; completes Android Google sign-in).

Private Safe: PIN hashed on the user. After a correct PIN, an HMAC cookie (`safeAuth`, 12 hours) is set with `NEXTAUTH_SECRET`. Five failures lock the PIN for 15 minutes (`src/lib/pinLock.ts`). The PIN is not encryption.

Sarvam keys are sealed before storage (`src/lib/secretBox.ts`) and are not returned to the browser.

## Environment names

No `.env.example`. Set these on the host. Do not commit values.

| Name | Used for |
| --- | --- |
| `MONGODB_URI` | Database |
| `NEXTAUTH_SECRET` | Sessions, HMAC cookies, sealed secrets |
| `NEXTAUTH_URL` | NextAuth base URL. Must be one origin. Locally that is `http://localhost:3000` |
| `NEXT_PUBLIC_APP_URL` | Links that leave the machine: email, share, QR. Read only via `appUrl()` in `src/lib/url.ts` |
| `NEXT_PUBLIC_SHARE_URL` | Optional override of the share base |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in and Drive |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini |
| `GROQ_API_KEY` | Groq |
| `PAID_GROK_API_KEY`, `PAID_GROK_MODEL` | Optional xAI key when admin sets Paid Grok (default `grok-4.3`) |
| `PAID_CLAUDE_API_KEY`, `PAID_CLAUDE_MODEL` | Optional Anthropic key when admin sets Paid Claude (default `claude-haiku-5-5`) |
| `SARVAM_API_KEY` | Founder Sarvam billing for admin grants |
| `SARVAM_ENABLED_EMAILS` | Deprecated allowlist. Prefer the admin toggle |
| `ADMIN_EMAILS` | Who may open `/admin`. Overrides the code default. Empty string means nobody |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Mail |
| `DRIVE_FOLDER_NAME` | Root folder name in Drive |
| `FEEDBACK_DRIVE_EMAIL` | Which admin Drive stores screenshots |
| `CAP_SERVER_URL` | Optional dev WebView address: an https tunnel, or `http://localhost:3000` over USB |
| `NEXT_DIST_DIR` | Alternate Next output directory |

`S3_BUCKET` and the `AWS_*` names in `README.md` are unused.

Google Cloud redirect URIs that must exist: `/api/auth/callback/google` and `/api/drive/callback`, for localhost and for production. Until the OAuth client is verified, Google expires refresh tokens on a short cycle. That is an ops blocker, not an app-code blocker.

## Android

`capacitor.config.ts` sets `server.url` to the production origin so Capacitor plugins inject on the live site. Offline cold start: `MainActivity` loads bundled `capacitor-web/index.html?offline=1`. `CAP_SERVER_URL` overrides the origin for device testing: https for a tunnel, or `http://localhost` for a USB phone through `adb reverse` (the only case that enables cleartext). The `run-android-usb` skill builds and installs the USB version, then syncs back to production. Deep link scheme: `com.allyouneed.app://`. Launcher static shortcut **Ask Jarvis** in `android/app/src/main/res/xml/shortcuts.xml` opens `com.allyouneed.app://jarvis`; `JarvisWidget` handles it via `@capacitor/app` (`src/lib/jarvisLaunch.ts`).

Plugins: `@capacitor/app`, `browser`, `local-notifications`, `preferences`, `share`, `@mindlib-capacitor/send-intent`. In-app `GoogleSignIn` (`GoogleSignInPlugin`, Credential Manager) returns a Google ID token for `GOOGLE_CLIENT_ID` as server client id; TS in `src/lib/native/googleSignIn.ts`; server `verifyGoogleIdToken` + NextAuth `google-id-token`. In-app `SmsInbox` (Java, `com.allyouneed.app.SmsInboxPlugin`) reads classic SMS for `/sms-inbox` (`listInbox`, `requestSmsAccess` with `@PermissionCallback`, `openAppSettings`, optional `startListening` for `smsReceived`); TS bridge in `src/lib/native/smsInbox.ts`. Saved SMS in Mongo: model `src/lib/models/SavedSms.ts`, actions `src/actions/savedSms.ts`, stable dedupe `src/lib/smsSourceKey.ts`, inbox UI `src/app/sms-inbox/page.tsx`. Jarvis `gatherContext` loads SavedSms (Private Safe via `assistantFilter`); it does not load Card or Digi Locker Document rows. In-app `AppUpdate` (`AppUpdatePlugin` + `ApkInstaller`) downloads `public/app-debug.apk` from the production host only and launches the system installer; `REQUEST_INSTALL_PACKAGES` in the manifest; bridge in `src/lib/native/appUpdate.ts` and `UpdateBanner.tsx`. Drive consent still uses `@capacitor/browser` Custom Tab + `native-handoff` / handoff token. Browser-only fixture: `?smsMock=1` on localhost via `src/lib/smsInboxMock.ts`.

**Google Cloud (Android native sign-in):** create an **Android** OAuth client with package `com.allyouneed.app` and SHA-1 of the APK signing key (`android/keystore/debug.keystore`, alias `savemylink`, password `android`). Current debug SHA-1: `CC:94:87:0D:20:47:3C:4F:C9:E8:70:9E:2C:FD:D6:16:B7:B6:C2:D9`. Keep the existing **Web** client for website sign-in, redirect URIs, and Drive; the ID token audience remains `GOOGLE_CLIENT_ID` from that web client.

Ship a new APK only when native code changes. Then bump `versionCode` and `versionName` in `android/app/build.gradle`, mirror both and the user-facing notes in `src/lib/appRelease.ts`, and replace `public/app-debug.apk`. `tests/unit/appRelease.test.ts` fails if Gradle and `LATEST` disagree. `.github/workflows/android.yml` checks the committed APK. `ApkInstaller` refuses a downloaded file whose `versionCode` is not higher than the one on the phone, so a stale `/app-debug.apk` cannot look installed while the banner stays.

## Scripts and checks

| Script | Role |
| --- | --- |
| `npm run dev` | `scripts/dev-safe.js` |
| `npm test` | Both Vitest projects, backend and frontend |
| `npm run test:backend` | Server project, including `scripts/self-check.mjs` |
| `npm run test:frontend` | Client project |
| `npm run suite` | The check before a production deploy: `tsc`, both projects, lint budget. `npm run verify` is the same command. It stops at the first failure. The agent skill `.cursor/skills/run-suite` runs every step and lists the failures |
| `npm run selfcheck` | `scripts/self-check.mjs` alone — invariants that must stay true without a database |
| `node scripts/check-dead-links.js` | Weekly dead-link mark |

The suite does not boot MongoDB and does not drive a browser. Server actions that need a database, and clicks through a real page, are still unproven here. A green suite means the pure rules on both sides still hold.

There is no end-to-end browser suite in the repo.

## Deploy

Vercel: set `NEXTAUTH_URL` and `NEXT_PUBLIC_APP_URL` to the same public https origin in production. They must stay separate in development, or invite emails contain `localhost`.

A VPS needs TLS (cookies and the microphone). Meeting upload needs a proxy body limit of at least 30MB. Cron: `0 3 * * 0` running `scripts/check-dead-links.js`.
