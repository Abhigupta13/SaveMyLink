---
name: deploy-ready
description: >-
  Runs AllYouNeed pre-production checks (typecheck, backend tests, frontend
  tests, lint budget) plus a production Next.js build and returns a deploy-ready
  or blocked verdict. Use when the user asks if the code is safe for production,
  ready to deploy, ship to Vercel, deploy-ready, or pre-release verification
  before push.
---

# Deploy-ready

Verdict for **shipping the web app** (Vercel / `next build`). Run every step, fix failures if the user asked you to fix them, then report.

## Command

From the repository root:

```bash
node .cursor/skills/deploy-ready/scripts/run-deploy-ready.mjs
```

Set `block_until_ms` to at least **300000** (5 minutes). The script runs typecheck, backend tests, frontend tests, lint budget, then `npm run build`. It does not stop on the first failure.

If `node_modules` is missing, run `npm install` once, then run the script. Do not start a second copy while one is still running.

Do **not** treat `npm run suite` alone as deploy-ready; it omits the production build.

## Read the log

After each step the script prints `===== DEPLOY-READY <step> exit N =====`. Then:

```
===== DEPLOY-READY SUMMARY =====
typecheck 0
backend 0
frontend 0
lint 0
build 0
verdict deploy-ready
```

`0` is pass for each step. **`verdict deploy-ready`** only when every step is `0`. Anything else is **`verdict blocked`**.

Pull problems only from failed steps (same rules as [run-suite](../run-suite/SKILL.md)):

- **typecheck** — each `error TS` line (file, line, message).
- **backend / frontend** — each `FAIL` test, assertion message, and `❯ file:line`.
- **lint** — `lint-budget: FAIL` and the rule tally (do not re-baseline with `--update`).
- **build** — Next.js compile errors, failed page/route messages, or missing env hints in the build log.

## Reply

Use this shape:

```markdown
## Deploy-ready

**Verdict:** deploy-ready | blocked

| Step | Result |
| --- | --- |
| Typecheck | pass / fail |
| Backend | pass / fail |
| Frontend | pass / fail |
| Lint budget | pass / fail |
| Production build | pass / fail |

## Problems

1. `path:line` — one sentence, from the tool output.

(None — safe to deploy the web app.)
```

When **verdict deploy-ready**, end with one short line: web deploy to Vercel is clear from this repo; confirm production env vars on the host separately.

When **blocked**, list every problem. Do not claim deploy-ready.

## Out of scope (say so if the user asked about them)

| Concern | This skill |
| --- | --- |
| Vercel `NEXTAUTH_URL`, `MONGODB_URI`, API keys | Not checked — names only in `docs/tech.md` |
| Live MongoDB / Drive / Gemini smoke tests | Not run |
| Android APK (`gradlew assembleRelease`, `cap sync`) | Not run — bump `build.gradle` + `appRelease.ts` and rebuild APK when native shell changes |
| `scripts/self-check.mjs` | Optional extra; not part of deploy-ready |
| Browser / device manual QA | Not run |

If the user only changed `android/`, `capacitor-web/`, or `capacitor.config.ts`, say deploy-ready covers the **hosted site**; they still need an APK build and install test for the shell.

## After a green verdict

Do not deploy unless the user asked. Commit/push/deploy follow their git and hosting rules.