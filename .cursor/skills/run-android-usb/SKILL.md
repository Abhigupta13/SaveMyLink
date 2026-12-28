---
name: run-android-usb
description: Builds, installs and opens the real AllYouNeed Android app on a USB-connected phone, loading the local dev server instead of production. Use when the user asks to test on their phone, run the Android app locally, test the APK over USB, reconnect the phone, or put the published app back on the phone.
---

# Run the Android app over USB

`adb reverse` makes the phone's `http://localhost:3000` reach this PC. No deploy, tunnel or Wi-Fi setup is needed.

## Workflow

1. **Dev server:** follow the `run-dev-local` skill, then confirm `http://localhost:3000/login` returns 200. If the port is open but requests hang, restart the server only after confirming the process belongs to this project.
2. **Phone:** USB connected, unlocked, USB debugging on.
3. **Run one command** from the repository root:

| Situation | Command |
| --- | --- |
| First run, or Java, Gradle, manifest, plugin or `capacitor.config.ts` changed | `node .cursor/skills/run-android-usb/scripts/android-usb.mjs` |
| Cable was unplugged or phone restarted | `node .cursor/skills/run-android-usb/scripts/android-usb.mjs --connect` |
| Testing finished, put the published APK back | `node .cursor/skills/run-android-usb/scripts/android-usb.mjs --restore` |

Web and server edits under `src/` need no rebuild while the dev server runs.

4. **Verify:** take a phone screenshot with adb and look at it. A successful launch command does not prove the page loaded. The offline screen means the dev server or `adb reverse` is down.

## Tell the user

- The test build replaces the installed app (same package) and only works with USB and the dev server running.
- Whether `.env.local` and `.env.prod` point at the same database. Compare without printing values. If they match, saves and deletes on the phone are real.

## Do not

- Do not copy the USB build to `public/app-debug.apk`. The script keeps it in `android/app/build/usb-dev/` and syncs the project back to production afterwards.
- Do not bump `versionCode` for a USB test.
- Do not uninstall the app to fix an install error without asking; it clears the app's local data.
