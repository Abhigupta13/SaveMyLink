package com.allyouneed.app;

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
    static final int NOTIF_ID = 4107;

    private static volatile boolean running;

    static boolean isRunning() {
        return running;
    }

    private SpeechRecognizer speechRecognizer;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final HeyJarvisListen listen = new HeyJarvisListen();
    private boolean listening;
    private long lastWakeAt;
    private final Runnable restartListen = () -> {
        if (!listening) startRecognizer();
    };
    private BroadcastReceiver stopReceiver;

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        createChannel();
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
        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else {
            startForeground(NOTIF_ID, notification);
        }
        scheduleListen(0);
        return START_STICKY;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel =
            new NotificationChannel(CHANNEL_ID, "Hey Jarvis", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Listening for Hey Jarvis while you use other apps");
        NotificationManager mgr = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (mgr != null) mgr.createNotificationChannel(channel);
    }

    private Notification buildNotification() {
        Intent stopIntent = new Intent(ACTION_STOP);
        stopIntent.setPackage(getPackageName());
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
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

    private void scheduleListen(int error) {
        mainHandler.removeCallbacks(restartListen);
        mainHandler.postDelayed(restartListen, HeyJarvisListen.restartDelay(error));
    }

    private void startRecognizer() {
        if (listening) return;
        if (!HeyJarvisListen.available(this)) return;
        if (speechRecognizer == null) {
            speechRecognizer = HeyJarvisListen.createRecognizer(this, serviceListener());
        }
        try {
            listen.beginListening(speechRecognizer, this);
        } catch (RuntimeException e) {
            listening = false;
        }
    }

    private RecognitionListener serviceListener() {
        return new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {
                listening = true;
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
                listen.restoreBeep(HeyJarvisService.this);
                scheduleListen(error);
            }

            @Override
            public void onResults(Bundle results) {
                listening = false;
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
        mainHandler.removeCallbacks(restartListen);
        listen.restoreBeep(this);
        if (speechRecognizer != null) {
            try {
                speechRecognizer.cancel();
            } catch (RuntimeException ignored) {
            }
        }
        HeyJarvisPlugin.fireWake(this);
        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.addCategory(Intent.CATEGORY_LAUNCHER);
        startActivity(open);
    }

    private void handleStopFromUser() {
        HeyJarvisPlugin.fireStopped(this);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        running = false;
        listening = false;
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