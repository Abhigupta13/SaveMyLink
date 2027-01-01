package com.allyouneed.app;

import android.app.ActivityOptions;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.SpeechRecognizer;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/** Foreground mic for "Keep listening" — stops when the user taps Stop or turns the setting off. */
public class HeyJarvisService extends Service {

    static final String ACTION_STOP = "com.allyouneed.app.HEY_JARVIS_STOP";
    static final String CHANNEL_ID = "hey_jarvis_listen";
    static final String WAKE_CHANNEL_ID = "hey_jarvis_wake";
    static final int NOTIF_ID = 4107;
    static final int WAKE_NOTIF_ID = 4108;

    private static volatile boolean running;

    static boolean isRunning() {
        return running;
    }

    private SpeechRecognizer speechRecognizer;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final HeyJarvisListen listen = new HeyJarvisListen();
    private boolean listening;
    private boolean starting;
    private long lastWakeAt;
    private final Runnable restartListen = () -> startRecognizer();
    private BroadcastReceiver stopReceiver;

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        createChannels();
        stopReceiver =
            new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    if (ACTION_STOP.equals(intent.getAction())) {
                        handleStopFromUser();
                    }
                }
            };
        IntentFilter filter = new IntentFilter(ACTION_STOP);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.registerReceiver(this, stopReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(stopReceiver, filter);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Notification notification = buildOngoingNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else {
            startForeground(NOTIF_ID, notification);
        }
        if (!HeyJarvisListen.onDeviceWakeAvailable(this)) {
            HeyJarvisPlugin.fireUnavailable("android");
            stopSelf();
            return START_NOT_STICKY;
        }
        listen.resetLanguage();
        scheduleListen(0);
        return START_STICKY;
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager mgr = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (mgr == null) return;
        NotificationChannel listen =
            new NotificationChannel(CHANNEL_ID, "Hey Jarvis", NotificationManager.IMPORTANCE_LOW);
        listen.setDescription("Listening for Hey Jarvis while you use other apps");
        mgr.createNotificationChannel(listen);
        NotificationChannel wake =
            new NotificationChannel(WAKE_CHANNEL_ID, "Jarvis", NotificationManager.IMPORTANCE_HIGH);
        wake.setDescription("Opens Jarvis after Hey Jarvis");
        wake.setSound(null, null);
        mgr.createNotificationChannel(wake);
    }

    private Notification buildOngoingNotification() {
        Intent stopIntent = new Intent(ACTION_STOP);
        stopIntent.setPackage(getPackageName());
        int piFlags = pendingFlags();
        PendingIntent stopPi = PendingIntent.getBroadcast(this, 0, stopIntent, piFlags);

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPi = PendingIntent.getActivity(this, 1, openIntent, piFlags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Listening for Hey Jarvis")
            .setContentText("Tap Stop to turn wake listening off")
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentIntent(openPi)
            .addAction(0, "Stop", stopPi)
            .setOngoing(true)
            .build();
    }

    private Intent jarvisLaunchIntent() {
        Intent jarvis = new Intent(this, MainActivity.class);
        jarvis.setAction(Intent.ACTION_VIEW);
        jarvis.setData(Uri.parse("com.allyouneed.app://jarvis"));
        jarvis.putExtra("open_jarvis", true);
        jarvis.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        return jarvis;
    }

    /** Bring the overlay up — no tap-to-talk card. Full-screen intent is the Android 10+ fallback. */
    private void launchJarvisOverlay() {
        Intent jarvis = jarvisLaunchIntent();
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                ActivityOptions opts = ActivityOptions.makeBasic();
                opts.setPendingIntentBackgroundActivityStartMode(
                    ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED);
                startActivity(jarvis, opts.toBundle());
            } else {
                startActivity(jarvis);
            }
        } catch (RuntimeException ignored) {
        }
        HeyJarvisPlugin.fireWake(this);
        int piFlags = pendingFlags();
        PendingIntent pi = PendingIntent.getActivity(this, 2, jarvis, piFlags);
        Notification n =
            new NotificationCompat.Builder(this, WAKE_CHANNEL_ID)
                .setContentTitle("Jarvis")
                .setContentText("What's up?")
                .setSmallIcon(R.drawable.ic_launcher_foreground)
                .setContentIntent(pi)
                .setFullScreenIntent(pi, true)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setTimeoutAfter(1500)
                .build();
        NotificationManager mgr = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (mgr != null) mgr.notify(WAKE_NOTIF_ID, n);
    }

    private static int pendingFlags() {
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return piFlags;
    }

    private void scheduleListen(int error) {
        mainHandler.removeCallbacks(restartListen);
        long delay = HeyJarvisListen.restartDelay(error);
        if (delay < 0) return;
        mainHandler.postDelayed(restartListen, delay);
    }

    private void startRecognizer() {
        if (listening || starting) return;
        if (!HeyJarvisListen.onDeviceWakeAvailable(this)) {
            HeyJarvisPlugin.fireUnavailable("android");
            return;
        }
        if (speechRecognizer == null) {
            speechRecognizer = HeyJarvisListen.createOnDeviceRecognizer(this, serviceListener());
        }
        if (speechRecognizer == null) {
            HeyJarvisPlugin.fireUnavailable("android");
            return;
        }
        starting = true;
        try {
            listen.beginListening(speechRecognizer, this);
        } catch (RuntimeException e) {
            listening = false;
            starting = false;
            scheduleListen(0);
        }
    }

    private RecognitionListener serviceListener() {
        return new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {
                listening = true;
                starting = false;
                listen.restoreBeep(HeyJarvisService.this);
            }

            @Override
            public void onBeginningOfSpeech() {}

            @Override
            public void onRmsChanged(float rmsdB) {}

            @Override
            public void onBufferReceived(byte[] buffer) {}

            @Override
            public void onEndOfSpeech() {}

            @Override
            public void onError(int error) {
                listening = false;
                starting = false;
                listen.restoreBeep(HeyJarvisService.this);
                if (HeyJarvisListen.isFatalError(error)) {
                    if (listen.advanceLanguage()) {
                        scheduleListen(0);
                        return;
                    }
                    HeyJarvisPlugin.fireUnavailable(
                        error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "mic" : "model");
                    return;
                }
                scheduleListen(error);
            }

            @Override
            public void onResults(Bundle results) {
                listening = false;
                starting = false;
                listen.restoreBeep(HeyJarvisService.this);
                if (handleWakeBundle(results)) return;
                if (speechRecognizer != null) scheduleListen(0);
            }

            @Override
            public void onPartialResults(Bundle partialResults) {
                handleWakeBundle(partialResults);
            }

            @Override
            public void onEvent(int eventType, Bundle params) {}
        };
    }

    private boolean handleWakeBundle(Bundle bundle) {
        if (!HeyJarvisListen.bundleHasWake(bundle)) return false;
        long now = android.os.SystemClock.elapsedRealtime();
        if (now - lastWakeAt < 2000) return true;
        lastWakeAt = now;
        onWakeDetected();
        return true;
    }

    private void onWakeDetected() {
        listening = false;
        starting = false;
        mainHandler.removeCallbacks(restartListen);
        listen.restoreBeep(this);
        if (speechRecognizer != null) {
            try {
                speechRecognizer.cancel();
            } catch (RuntimeException ignored) {
            }
        }
        if (HeyJarvisPlugin.isActivityForeground()) {
            HeyJarvisPlugin.fireWake(this);
        } else {
            launchJarvisOverlay();
        }
        scheduleListen(0);
    }

    private void handleStopFromUser() {
        HeyJarvisPlugin.fireStopped(this);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        running = false;
        listening = false;
        starting = false;
        mainHandler.removeCallbacks(restartListen);
        listen.restoreBeep(this);
        if (speechRecognizer != null) {
            try {
                speechRecognizer.destroy();
            } catch (RuntimeException ignored) {
            }
            speechRecognizer = null;
        }
        if (stopReceiver != null) {
            try {
                unregisterReceiver(stopReceiver);
            } catch (IllegalArgumentException ignored) {
            }
            stopReceiver = null;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}