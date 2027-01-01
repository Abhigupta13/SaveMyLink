import { describe, expect, test } from 'vitest';
import { isJarvisLaunchUrl } from '@/lib/jarvisLaunch';

describe('isJarvisLaunchUrl', () => {
  test('native jarvis deep link', () => {
    expect(isJarvisLaunchUrl('com.allyouneed.app://jarvis')).toBe(true);
  });

  test('web query opens jarvis', () => {
    expect(isJarvisLaunchUrl('https://allyouneedvault.vercel.app/?jarvis=1')).toBe(true);
  });

  test('auth and drive links stay false', () => {
    expect(isJarvisLaunchUrl('com.allyouneed.app://auth?code=x')).toBe(false);
    expect(isJarvisLaunchUrl('com.allyouneed.app://drive?to=%2Fprofile')).toBe(false);
  });
});