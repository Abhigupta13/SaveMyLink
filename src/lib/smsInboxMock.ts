/**
 * Local dev-only mock for /sms-inbox (?smsMock=1 on localhost). Never enabled in production.
 */
import type { SmsInboxRow, SmsPermissionState } from '@/lib/native/smsInboxPlugin';

let mockPerm: SmsPermissionState = 'prompt';

export const SMS_MOCK_MESSAGES: SmsInboxRow[] = [
  {
    id: 'mock-1',
    address: 'JD-HDFCBK',
    body: 'OTP 482910 is your HDFC login code. Do not share.',
    date: Date.now() - 3600_000,
    read: true,
  },
  {
    id: 'mock-2',
    address: 'AX-ICICI',
    body: 'Acct XX1234 debited INR 1,250.50 on 12-Dec. Avl bal INR 42,100.',
    date: Date.now() - 86_400_000,
    read: false,
  },
  {
    id: 'mock-3',
    address: '+919876543210',
    body: 'Package arriving tomorrow between 2–5pm. Track at example.com/track/9X2',
    date: Date.now() - 172_800_000,
    read: true,
  },
  {
    id: 'mock-4',
    address: 'VM-JIO',
    body: 'Your Jio plan of 299 expires in 2 days. Recharge now to stay connected.',
    date: Date.now() - 200_000_000,
    read: true,
  },
  {
    id: 'mock-5',
    address: 'AM-AMAZON',
    body: 'Your order of earphones has been delivered. Rate your experience.',
    date: Date.now() - 250_000_000,
    read: true,
  },
  {
    id: 'mock-6',
    address: 'VK-KOTAKB',
    body: 'INR 3,499 spent on KOTAK card xx2211 at SWIGGY. Not you? Call 18602662666.',
    date: Date.now() - 300_000_000,
    read: true,
  },
  {
    id: 'mock-7',
    address: '+918765432109',
    body: 'Meeting moved to 6pm. Bring the quotes from last week.',
    date: Date.now() - 360_000_000,
    read: true,
  },
  {
    id: 'mock-8',
    address: 'BX-BHARTI',
    body: 'Data pack 1.5GB/day activated. Validity 28 days. Helpline 198.',
    date: Date.now() - 420_000_000,
    read: true,
  },
];

export function smsMockEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') return false;
  return new URLSearchParams(window.location.search).get('smsMock') === '1';
}

export function smsMockGetPermission(): SmsPermissionState {
  return mockPerm;
}

export function smsMockRequestPermission(): SmsPermissionState {
  mockPerm = 'granted';
  return mockPerm;
}

export function smsMockResetPermission(): void {
  mockPerm = 'prompt';
}

export async function smsMockListInbox(): Promise<SmsInboxRow[]> {
  if (mockPerm !== 'granted') {
    throw new Error('SMS permission not granted');
  }
  return [...SMS_MOCK_MESSAGES];
}