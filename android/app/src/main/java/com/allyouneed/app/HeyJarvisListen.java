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
 * Shared SpeechRecognizer setup for Hey Jarvis. Android plays a listening chime on every
 * startListening; wake listening restarts on silence, so that chime would loop unless we mute
 * the beep streams for the start call. Never mute STREAM_MUSIC — that ducks Jarvis TTS.
 */
final class HeyJarvisListen {

    static final long RESTART_MS = 450;
    static final long BUSY_MS = 1000;

    private static final int[] BEEP_STREAMS = {
        AudioManager.STREAM_SYSTEM,
        AudioManager.STREAM_NOTIFICATION,
    };

    private final int[] savedVolume = { -1, -1 };
    private boolean muted;

    Intent intent() {
        Intent listen = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        listen.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        listen.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN");
        listen.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        listen.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        listen.putExtra("android.speech.extra.DICTATION_MODE", true);
        listen.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 15000);
        listen.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 15000);
        listen.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 15000);
        return listen;
    }

    static SpeechRecognizer createRecognizer(Context context, RecognitionListener listener) {
        SpeechRecognizer rec;
        if (Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
            rec = SpeechRecognizer.createOnDeviceSpeechRecognizer(context);
        } else {
            rec = SpeechRecognizer.createSpeechRecognizer(context);
        }
        rec.setRecognitionListener(listener);
        return rec;
    }

    void beginListening(SpeechRecognizer recognizer, Context context) {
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

    static long restartDelay(int error) {
        if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || error == SpeechRecognizer.ERROR_CLIENT) {
            return BUSY_MS;
        }
        return RESTART_MS;
    }

    static boolean available(Context context) {
        return SpeechRecognizer.isRecognitionAvailable(context);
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