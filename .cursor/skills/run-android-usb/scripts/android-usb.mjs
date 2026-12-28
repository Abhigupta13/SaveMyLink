#!/usr/bin/env node
/**
 * Run the real Android app on a USB-connected phone against this PC's dev server.
 *
 *   node .cursor/skills/run-android-usb/scripts/android-usb.mjs            build, install, open
 *   node .cursor/skills/run-android-usb/scripts/android-usb.mjs --connect  reconnect USB, reopen (no build)
 *   node .cursor/skills/run-android-usb/scripts/android-usb.mjs --restore  reinstall public/app-debug.apk
 *
 * Set ANDROID_SERIAL when more than one phone is connected.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ID = 'com.allyouneed.app';
const PORT = 3000;
const DEV_URL = `http://localhost:${PORT}`;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const androidDir = join(root, 'android');
const windows = process.platform === 'win32';
const mode = process.argv[2] ?? '--build';

function fail(message) {
  throw new Error(message);
}

function findAdb() {
  const props = join(androidDir, 'local.properties');
  const fromProps = existsSync(props)
    ? readFileSync(props, 'utf8').match(/^sdk\.dir=(.+)$/m)?.[1].trim().replace(/\\(.)/g, '$1')
    : undefined;
  for (const sdk of [fromProps, process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT]) {
    if (!sdk) continue;
    const adb = join(sdk, 'platform-tools', windows ? 'adb.exe' : 'adb');
    if (existsSync(adb)) return adb;
  }
  return fail('adb not found. Check sdk.dir in android/local.properties.');
}

function pickDevice(adb) {
  const result = spawnSync(adb, ['devices'], { encoding: 'utf8' });
  if (result.status !== 0) fail(`adb devices failed: ${result.stderr}`);
  const devices = result.stdout.split(/\r?\n/).slice(1)
    .map((line) => line.trim().split(/\s+/)).filter((parts) => parts.length >= 2);
  const wanted = process.env.ANDROID_SERIAL;
  if (devices.some(([serial, state]) => state === 'unauthorized' && (!wanted || serial === wanted))) {
    fail('Phone is unauthorized. Unlock it and accept "Allow USB debugging".');
  }
  const ready = devices.filter(([, state]) => state === 'device').map(([serial]) => serial);
  if (wanted) return ready.includes(wanted) ? wanted : fail(`ANDROID_SERIAL ${wanted} is not connected.`);
  if (ready.length === 0) fail('No phone found. Connect USB and turn on USB debugging.');
  if (ready.length > 1) fail(`Several devices connected: ${ready.join(', ')}. Set ANDROID_SERIAL.`);
  return ready[0];
}

function run(command, args, options = {}) {
  console.log(`\n> ${args.join(' ')}`);
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) fail(`Failed: ${args.join(' ')}`);
}

function capSync(serverUrl) {
  const env = { ...process.env };
  delete env.CAP_SERVER_URL;
  if (serverUrl) env.CAP_SERVER_URL = serverUrl;
  run('npx', ['cap', 'sync', 'android'], { env, shell: windows });
}

function build() {
  const output = join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  const usbDir = join(androidDir, 'app', 'build', 'usb-dev');
  const usbApk = join(usbDir, 'usb-dev.apk');
  try {
    capSync(DEV_URL);
    run(windows ? '.\\gradlew.bat' : './gradlew', ['assembleDebug'], { cwd: androidDir, shell: windows });
    // Moved out of the normal output path so a localhost build is never published by mistake.
    mkdirSync(usbDir, { recursive: true });
    renameSync(output, usbApk);
  } finally {
    // The next normal build must point at production, even if this one failed.
    capSync();
  }
  return usbApk;
}

function main() {
  if (!['--build', '--connect', '--restore'].includes(mode)) fail(`Unknown option: ${mode}`);
  const adb = findAdb();
  const serial = pickDevice(adb);
  const onPhone = (...args) => run(adb, ['-s', serial, ...args]);

  if (mode === '--restore') {
    onPhone('install', '-r', join(root, 'public', 'app-debug.apk'));
    console.log('\nThe published APK is back on the phone.');
    return;
  }

  if (mode === '--build') onPhone('install', '-r', build());
  onPhone('reverse', `tcp:${PORT}`, `tcp:${PORT}`);
  onPhone('shell', 'am', 'force-stop', APP_ID);
  onPhone('shell', 'am', 'start', '-n', `${APP_ID}/.MainActivity`);
  console.log(`\nApp opened on ${serial}, using ${DEV_URL} on this PC.`);
}

try {
  main();
} catch (error) {
  console.error(`\n[android-usb] ${error.message}`);
  process.exitCode = 1;
}
