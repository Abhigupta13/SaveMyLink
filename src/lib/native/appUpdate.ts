import { publishedApkUrl } from '@/lib/appRelease';
import { appUrl } from '@/lib/url';
import { AppUpdateNative } from './appUpdatePlugin';

/** Absolute HTTPS URL of the APK on this deploy, with cache-busting version query. */
export function absolutePublishedApkUrl(): string {
  const rel = publishedApkUrl();
  if (typeof window !== 'undefined') {
    return new URL(rel, window.location.origin).href;
  }
  const base = appUrl();
  return base ? `${base}${rel}` : rel;
}

export async function installPublishedApk(url?: string): Promise<{ needPermission?: boolean }> {
  const target = url ?? absolutePublishedApkUrl();
  const result = await AppUpdateNative.install({ url: target });
  if (result && typeof result === 'object' && result.status === 'needPermission') {
    return { needPermission: true };
  }
  return {};
}

export { AppUpdateNative };