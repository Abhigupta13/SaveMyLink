package com.allyouneed.app;

import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import java.util.ArrayList;

/**
 * Shared SpeechRecognizer setup for Hey Jarvis. Wake uses on-device recognition only — idle audio
 * never leaves the phone. Android plays a listening chime on every startListening; wake restarts on
 * silence, so beep streams are muted for the start call. Never mute STREAM_MUSIC — that ducks TTS.
 */
final class HeyJarvisListen {

    static final long RESTART_MS = 450;
    static final long BUSY_MS = 1000;

    /** Fallbacks only. Prefer the locale checkRecognitionSupport reports as installed (often en-GB). */
    static final String[] LANGUAGE_TRY = { "en-GB", "en-US", "en-IN" };

    private static final int[] BEEP_STREAMS = {
        AudioManager.STREAM_SYSTEM,
        AudioManager.STREAM_NOTIFICATION,
    };

    private final int[] savedVolume = { -1, -1 };
    private boolean muted;
    private String language = LANGUAGE_TRY[0];
    private int fallbackIndex;

    String currentLanguage() {
        return language;
    }

    boolean advanceLanguage() {
        while (fallbackIndex < LANGUAGE_TRY.length) {
            String next = LANGUAGE_TRY[fallbackIndex++];
            if (!next.equalsIgnoreCase(language)) {
                language = next;
                return true;
            }
        }
        return false;
    }

    void resetLanguage() {
        language = LANGUAGE_TRY[0];
        fallbackIndex = 0;
    }

    void setLanguage(String tag) {
        if (tag == null || tag.isEmpty()) return;
        language = tag;
    }

    Intent intent() {
        Intent listen = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        listen.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        listen.putExtra(RecognizerIntent.EXTRA_LANGUAGE, currentLanguage());
        listen.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        listen.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        listen.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 15000);
        listen.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 15000);
        listen.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 15000);
        if (Build.VERSION.SDK_INT >= 31) {
            listen.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        }
        return listen;
    }

    /** Hey Jarvis wake needs API 31+ on-device recognition. */
    static boolean onDeviceWakeAvailable(Context context) {
        return Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(context);
    }

    static SpeechRecognizer createOnDeviceRecognizer(Context context, RecognitionListener listener) {
        if (!onDeviceWakeAvailable(context)) return null;
        SpeechRecognizer rec = SpeechRecognizer.createOnDeviceSpeechRecognizer(context);
        rec.setRecognitionListener(listener);
        return rec;
    }

    void beginListening(SpeechRecognizer recognizer, Context context) {
        android.util.Log.i("HeyJarvis", "listen lang=" + currentLanguage());
        muteBeep(context);
        try {
            recognizer.startListening(intent());
        } catch (RuntimeException e) {
            restoreBeep(context);
            throw e;
        }
    }

    void restartListening(SpeechRecognizer recognizer, Context context) {
        muteBeep(context);
        try {
            recognizer.cancel();
            recognizer.startListening(intent());
        } catch (RuntimeException e) {
            restoreBeep(context);
            throw e;
        }
    }

    void muteBeep(Context context) {
        AudioManager am = audio(context);
        if (am == null || muted) return;
        for (int i = 0; i < BEEP_STREAMS.length; i++) {
            savedVolume[i] = am.getStreamVolume(BEEP_STREAMS[i]);
            try {
                am.setStreamVolume(BEEP_STREAMS[i], 0, 0);
            } catch (RuntimeException ignored) {
            }
        }
        muted = true;
    }

    void restoreBeep(Context context) {
        AudioManager am = audio(context);
        if (am == null || !muted) return;
        for (int i = 0; i < BEEP_STREAMS.length; i++) {
            if (savedVolume[i] < 0) continue;
            try {
                am.setStreamVolume(BEEP_STREAMS[i], savedVolume[i], 0);
            } catch (RuntimeException ignored) {
            }
            savedVolume[i] = -1;
        }
        muted = false;
    }

    static boolean isFatalError(int error) {
        return error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS
            || error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED
            || error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE;
    }

    static long restartDelay(int error) {
        if (isFatalError(error)) return -1;
        if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || error == SpeechRecognizer.ERROR_CLIENT) {
            return BUSY_MS;
        }
        return RESTART_MS;
    }

    static boolean bundleHasWake(Bundle bundle) {
        if (bundle == null) return false;
        ArrayList<String> matches = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (matches == null) return false;
        for (String text : matches) {
            if (HeyJarvisMatcher.matches(text)) return true;
        }
        return false;
    }

    @SuppressWarnings("deprecation")
    private static AudioManager audio(Context context) {
        return (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
    }
}