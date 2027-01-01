package com.allyouneed.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.CookieManager;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

/**
 * Downloads the published APK from this app's own site and hands it to the system installer.
 * Shared by the Capacitor plugin (update banner) and the WebView download listener (/download).
 */
public final class ApkInstaller {

    private static final String UPDATE_FILE = "update.apk";
    private static final String CANONICAL_HOST = "allyouneedvault.vercel.app";

    private static volatile File pendingApk;
    private static volatile ProgressListener pendingListener;

    public interface ProgressListener {
        void onProgress(int percent);

        void onInstallPrompt();

        /** User-visible error, or the sentinel NEED_INSTALL_PERMISSION. */
        void onError(String message);
    }

    private ApkInstaller() {}

    public static boolean isApk(String url, String mimeType) {
        if ("application/vnd.android.package-archive".equals(mimeType)) return true;
        if (url == null) return false;
        int query = url.indexOf('?');
        String path = query == -1 ? url : url.substring(0, query);
        return path.toLowerCase(Locale.ROOT).endsWith(".apk");
    }

    public static boolean isAllowedInstallUrl(Context context, String urlString) {
        if (urlString == null || urlString.isEmpty()) return false;
        Uri uri;
        try {
            uri = Uri.parse(urlString);
        } catch (RuntimeException e) {
            return false;
        }
        String scheme = uri.getScheme();
        if (scheme == null) return false;
        if ("https".equalsIgnoreCase(scheme)) {
            // ok
        } else if ("http".equalsIgnoreCase(scheme) && isLocalDevHost(uri.getHost())) {
            // tunnel / localhost dev only
        } else {
            return false;
        }
        String path = uri.getPath();
        if (path == null || !path.toLowerCase(Locale.ROOT).endsWith(".apk")) return false;
        String host = uri.getHost();
        if (host == null) return false;
        host = host.toLowerCase(Locale.ROOT);
        if (host.equals(CANONICAL_HOST)) return true;
        if (host.endsWith(".vercel.app")) return true;
        if (isLocalDevHost(host)) return true;
        return false;
    }

    private static boolean isLocalDevHost(String host) {
        if (host == null) return false;
        host = host.toLowerCase(Locale.ROOT);
        return host.equals("localhost")
            || host.equals("127.0.0.1")
            || host.endsWith(".pinggy.io")
            || host.contains("pinggy")
            || host.contains("trycloudflare")
            || host.endsWith(".loca.lt")
            || host.contains("ngrok");
    }

    public static boolean needsInstallPermission(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return !context.getPackageManager().canRequestPackageInstalls();
        }
        return false;
    }

    public static void openUnknownSourcesSettings(Activity activity) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                Intent intent =
                    new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + activity.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(intent);
            } catch (RuntimeException e) {
                Intent fallback =
                    new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                fallback.setData(Uri.fromParts("package", activity.getPackageName(), null));
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(fallback);
            }
        }
    }

    public static void startInstall(Activity activity, String url, ProgressListener listener) {
        if (!isAllowedInstallUrl(activity, url)) {
            listener.onError("This update link is not from ALL you need.");
            return;
        }
        new Thread(
                () -> {
                    try {
                        File apk = download(activity, url, listener);
                        activity.runOnUiThread(() -> promptInstall(activity, apk, listener));
                    } catch (Exception e) {
                        String msg =
                            e.getMessage() != null
                                ? e.getMessage()
                                : "Download failed. Try again from the download page.";
                        activity.runOnUiThread(() -> listener.onError(msg));
                    }
                })
            .start();
    }

    public static void resumePendingInstall(Activity activity) {
        resumePendingInstall(activity, null);
    }

    public static void resumePendingInstall(Activity activity, ProgressListener listener) {
        if (pendingApk == null || !pendingApk.exists()) return;
        if (needsInstallPermission(activity)) return;
        File apk = pendingApk;
        pendingApk = null;
        ProgressListener cb = listener != null ? listener : pendingListener;
        pendingListener = null;
        if (cb == null) {
            cb = silentListenerForActivity(activity);
        }
        promptInstall(activity, apk, cb);
    }

    private static void promptInstall(Activity activity, File apk, ProgressListener listener) {
        if (listener == null) {
            listener = silentListenerForActivity(activity);
        }
        if (needsInstallPermission(activity)) {
            pendingApk = apk;
            pendingListener = listener;
            openUnknownSourcesSettings(activity);
            listener.onError("NEED_INSTALL_PERMISSION");
            return;
        }
        String stale = staleDownloadReason(activity, apk);
        if (stale != null) {
            listener.onError(stale);
            return;
        }
        try {
            String authority = activity.getPackageName() + ".fileprovider";
            Uri uri = FileProvider.getUriForFile(activity, authority, apk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
            listener.onInstallPrompt();
        } catch (RuntimeException e) {
            listener.onError(
                "Could not open the installer. Uninstall this copy, then install from the download page.");
        }
    }

    private static ProgressListener silentListenerForActivity(Activity activity) {
        return new ProgressListener() {
            @Override
            public void onProgress(int percent) {}

            @Override
            public void onInstallPrompt() {}

            @Override
            public void onError(String message) {
                if ("NEED_INSTALL_PERMISSION".equals(message)) return;
                Toast.makeText(activity, message, Toast.LENGTH_LONG).show();
            }
        };
    }

    private static File download(Context context, String urlString, ProgressListener listener)
        throws Exception {
        URL url = new URL(urlString);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setInstanceFollowRedirects(true);
        conn.setUseCaches(false);
        conn.setConnectTimeout(30_000);
        conn.setReadTimeout(120_000);
        conn.setRequestProperty("Cache-Control", "no-cache");
        String cookie = CookieManager.getInstance().getCookie(urlString);
        if (cookie != null) {
            conn.setRequestProperty("Cookie", cookie);
        }
        int code = conn.getResponseCode();
        if (code < 200 || code >= 300) {
            conn.disconnect();
            throw new Exception("Server returned " + code);
        }
        int total = conn.getContentLength();
        File out = new File(context.getCacheDir(), UPDATE_FILE);
        if (out.exists() && !out.delete()) {
            // overwrite in place
        }
        try (InputStream in = conn.getInputStream();
                FileOutputStream fos = new FileOutputStream(out)) {
            byte[] buf = new byte[8192];
            int read;
            int done = 0;
            int lastPct = -1;
            while ((read = in.read(buf)) != -1) {
                fos.write(buf, 0, read);
                done += read;
                if (total > 0) {
                    int pct = (int) ((done * 100L) / total);
                    if (pct != lastPct) {
                        lastPct = pct;
                        listener.onProgress(pct);
                    }
                }
            }
        } finally {
            conn.disconnect();
        }
        if (out.length() < 100_000) {
            out.delete();
            throw new Exception("Downloaded file looks too small.");
        }
        listener.onProgress(100);
        return out;
    }

    /**
     * Installing an APK whose versionCode is not higher than the one already on the phone looks
     * like success on some devices (the sheet says Installed) and changes nothing, so the in-app
     * banner stays up. Refuse that file instead of sending people through uninstall.
     */
    static String staleDownloadReason(Context context, File apk) {
        PackageManager pm = context.getPackageManager();
        PackageInfo incoming = pm.getPackageArchiveInfo(apk.getAbsolutePath(), 0);
        if (incoming == null || incoming.packageName == null) {
            return "That download is not an installable app. Try again from the download page.";
        }
        if (!incoming.packageName.equals(context.getPackageName())) {
            return "That file is a different app. Download the update from ALL you need.";
        }
        long incomingCode = packageVersionCode(incoming);
        try {
            PackageInfo installed = pm.getPackageInfo(context.getPackageName(), 0);
            if (incomingCode <= packageVersionCode(installed)) {
                return "This file is not newer than the app already on your phone. The download page still has the old APK.";
            }
        } catch (PackageManager.NameNotFoundException e) {
            // First install of this package — any positive code is fine.
        }
        return null;
    }

    @SuppressWarnings("deprecation")
    private static long packageVersionCode(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return info.getLongVersionCode();
        }
        return info.versionCode;
    }
}
