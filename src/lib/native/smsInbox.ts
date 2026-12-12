'use client';

import { isNativeApp } from '@/lib/nativeBridge';
import {
  smsMockEnabled,
  smsMockGetPermission,
  smsMockListInbox,
  smsMockRequestPermission,
} from '@/lib/smsInboxMock';
import { SmsInboxNative, type SmsInboxRow, type SmsPermissionState } from './smsInboxPlugin';

export type { SmsInboxRow };

export async function smsInboxAvailable(): Promise<boolean> {
  if (smsMockEnabled()) return true;
  return isNativeApp();
}

function readSmsPerm(result: { sms?: SmsPermissionState }): SmsPermissionState {
  return result.sms ?? 'prompt';
}

export async function getSmsPermission(): Promise<SmsPermissionState> {
  if (smsMockEnabled()) return smsMockGetPermission();
  if (!(await isNativeApp())) return 'denied';
  try {
    return readSmsPerm(await SmsInboxNative.checkPermissions());
  } catch {
    return 'prompt';
  }
}

export async function requestSmsPermission(): Promise<SmsPermissionState> {
  if (smsMockEnabled()) return smsMockRequestPermission();
  if (!(await isNativeApp())) return 'denied';
  try {
    return readSmsPerm(await SmsInboxNative.requestSmsAccess());
  } catch {
    return readSmsPerm(await SmsInboxNative.requestPermissions());
  }
}

export async function listSmsInbox(limit = 100): Promise<SmsInboxRow[]> {
  if (smsMockEnabled()) return smsMockListInbox();
  const { messages } = await SmsInboxNative.listInbox({ limit });
  return messages || [];
}

export async function openSmsAppSettings(): Promise<void> {
  if (smsMockEnabled()) return;
  if (!(await isNativeApp())) return;
  await SmsInboxNative.openAppSettings();
}

export async function listenForNewSms(onRefresh: () => void): Promise<() => void> {
  if (smsMockEnabled()) return async () => {};
  await SmsInboxNative.startListening();
  const handle = await SmsInboxNative.addListener('smsReceived', onRefresh);
  return async () => {
    await handle.remove();
    await SmsInboxNative.stopListening().catch(() => {});
  };
}

export function normalizeSmsPerm(state: SmsPermissionState): 'needs_access' | 'granted' | 'denied' {
  if (state === 'granted') return 'granted';
  if (state === 'denied') return 'denied';
  return 'needs_access';
}