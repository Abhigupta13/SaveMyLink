---
name: run-suite
description: >-
  Runs the AllYouNeed pre-production suite (typecheck, backend tests, frontend
  tests, lint budget) and lists every failure. Use when the user asks to run
  the suite, verify before production, check tests, or names run-suite.
---

# Run the suite

Run every step, then list what failed. Do not fix anything unless the user asked for a fix in the same message.

## Command

From the repository root, run:

```bash
node .cursor/skills/run-suite/scripts/run-all.mjs
```

Set `block_until_ms` to at least 180000. The script runs typecheck, `test:backend`, `test:frontend`, and `lint:budget` one after another. It keeps going after a failure. `npm run suite` stops at the first red step, so do not use it for this report.

If `node_modules` is missing, run `npm install` once and then run the script. Do not start a second copy while one is still running.

## Read the log

The script prints a banner and an exit line for each step, then:

```
===== SUITE SUMMARY =====
typecheck 0
backend 0
frontend 0
lint 0
```

`0` is pass. Anything else is fail. Trust those four lines.

Pull problems only from the failed steps:

- **typecheck** — each `error TS` line. Keep the file, line, and message.
- **backend / frontend** — each `FAIL` test name, the assertion message, and the `❯ file:line` under it. Include the project name (`backend` or `frontend`) from the Vitest banner.
- **lint** — the `lint-budget: FAIL` line (count, budget, delta) and the rule tally under it. That script does not name files. Do not re-baseline with `--update`.

A passing step contributes no problems. If the summary is all zeros, the problem list is empty.

## Reply

Use this shape:

```markdown
## Suite

| Step | Result |
| --- | --- |
| Typecheck | pass |
| Backend | pass |
| Frontend | pass |
| Lint budget | pass |

## Problems

1. `path:line` — what failed, in one sentence.

No problems.
```

Number every problem. Quote the tool's message. Do not add a problem the log did not show.

End with one line: a green suite means the pure rules still hold. MongoDB actions and a real browser pass are still separate.
