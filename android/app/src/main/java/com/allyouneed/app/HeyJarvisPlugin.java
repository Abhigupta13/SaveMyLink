package com.allyouneed.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@CapacitorPlugin(
    name = "HeyJarvis",
    permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone") }
)
public class HeyJarvisPlugin extends Plugin {

    private static HeyJarvisPlugin instance;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final HeyJarvisListen listen = new HeyJarvisListen();
    private final Runnable restartOpen = () -> startOpenRecognizer();
    /** What Profile asked for — survives pause without calling it "off". */
    private String desiredMode = "off";
    private SpeechRecognizer openRecognizer;
    private boolean openListening;
    private long lastWakeAt;
    private TextToSpeech tts;
    private boolean ttsReady;
    private PluginCall pendingSpeakCall;

    @Override
    public void load() {
        instance = this;
    }

    static void fireWake(Context context) {
        if (instance != null) {
            instance.notifyListeners("wake", new JSObject());
        }
    }

    static void fireStopped(Context context) {
        if (instance != null) {
            instance.notifyListeners("stopped", new JSObject());
        }
    }

    @PluginMethod
    public void getListeningMode(PluginCall call) {
        JSObject out = new JSObject();
        out.put("mode", desiredMode);
        call.resolve(out);
    }

    @PluginMethod
    public void requestMicAccess(PluginCall call) {
        if (hasMic()) {
            call.resolve(micStates());
            return;
        }
        requestPermissionForAlias("microphone", call, "micPermissionCallback");
    }

    @PermissionCallback
    private void micPermissionCallback(PluginCall call) {
        call.resolve(micStates());
    }

    @PluginMethod
    public void start(PluginCall call) {
        String mode = call.getString("mode", "open");
        if (!"open".equals(mode) && !"running".equals(mode)) {
            call.reject("Unknown mode");
            return;
        }
        if (!hasMic()) {
            call.reject("Microphone permission not granted");
            return;
        }
        onMain(
            () -> {
                try {
                    if (mode.equals(desiredMode) && isRunningForMode(mode)) {
                        call.resolve();
                        return;
                    }
                    if ("running".equals(desiredMode)) {
                        getContext().stopService(new Intent(getContext(), HeyJarvisService.class));
                    }
                    stopOpenRecognizer(true);
                    desiredMode = mode;
                    if ("running".equals(mode)) {
                        Intent service = new Intent(getContext(), HeyJarvisService.class);
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            getContext().startForegroundService(service);
                        } else {
                            getContext().startService(service);
                        }
                        call.resolve();
                        return;
                    }
                    startOpenRecognizer();
                    call.resolve();
                } catch (RuntimeException e) {
                    desiredMode = "off";
                    String msg = e.getMessage();
                    call.reject(msg != null && !msg.isEmpty() ? msg : "Could not start listening");
                }
            });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        onMain(
            () -> {
                desiredMode = "off";
                stopOpenRecognizer(true);
                getContext().stopService(new Intent(getContext(), HeyJarvisService.class));
                mainHandler.post(call::resolve);
            });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        String lang = call.getString("lang", "en-IN");
        if (text.trim().isEmpty()) {
            call.resolve();
            return;
        }
        onMain(
            () -> {
                ensureTts();
                if (!ttsReady) {
                    call.reject("Speech not available");
                    return;
                }
                finishSpeakCall();
                pendingSpeakCall = call;
                Locale locale = localeForTag(lang);
                tts.setLanguage(locale);
                pickMaleVoice(locale);
                Bundle params = new Bundle();
                params.putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, "jarvis");
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, "jarvis");
            });
    }

    @PluginMethod
    public void stopSpeak(PluginCall call) {
        onMain(
            () -> {
                if (tts != null) tts.stop();
                finishSpeakCall();
                call.resolve();
            });
    }

    private void ensureTts() {
        if (tts != null) return;
        tts =
            new TextToSpeech(
                getContext(),
                status -> {
                    ttsReady = status == TextToSpeech.SUCCESS;
                    if (ttsReady) {
                        tts.setOnUtteranceProgressListener(
                            new UtteranceProgressListener() {
                                @Override
                                public void onStart(String utteranceId) {}

                                @Override
                                public void onDone(String utteranceId) {
                                    mainHandler.post(HeyJarvisPlugin.this::finishSpeakCall);
                                }

                                @Override
                                public void onError(String utteranceId) {
                                    mainHandler.post(HeyJarvisPlugin.this::finishSpeakCall);
                                }
                            });
                    }
                });
    }

    private void finishSpeakCall() {
        if (pendingSpeakCall != null) {
            pendingSpeakCall.resolve();
            pendingSpeakCall = null;
        }
    }

    private void pickMaleVoice(Locale locale) {
        if (tts == null || Build.VERSION.SDK_INT < 21) return;
        Set<Voice> voices = tts.getVoices();
        if (voices == null) return;
        String wantLang = locale.getLanguage();
        Voice fallback = null;
        for (Voice v : voices) {
            if (v.isNetworkConnectionRequired()) continue;
            Locale vl = v.getLocale();
            if (vl == null || !wantLang.equals(vl.getLanguage())) continue;
            if (fallback == null) fallback = v;
            String name = v.getName().toLowerCase(Locale.ROOT);
            if (name.contains("male") || name.contains("rishi") || name.contains("prabhat") || name.contains("madhur")) {
                tts.setVoice(v);
                return;
            }
        }
        if (fallback != null) tts.setVoice(fallback);
    }

    private static Locale localeForTag(String tag) {
        if (tag == null || tag.isEmpty()) return Locale.forLanguageTag("en-IN");
        return Locale.forLanguageTag(tag.replace('_', '-'));
    }

    private boolean isRunningForMode(String mode) {
        if ("running".equals(mode)) return HeyJarvisService.isRunning();
        if ("open".equals(mode)) return openRecognizer != null;
        return false;
    }

    private void onMain(Runnable work) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            work.run();
            return;
        }
        mainHandler.post(work);
    }

    @Override
    protected void handleOnPause() {
        if ("open".equals(desiredMode)) stopOpenRecognizer(false);
    }

    @Override
    protected void handleOnResume() {
        if ("open".equals(desiredMode)) startOpenRecognizer();
    }

    @Override
    protected void handleOnDestroy() {
        desiredMode = "off";
        stopOpenRecognizer(true);
        getContext().stopService(new Intent(getContext(), HeyJarvisService.class));
        if (tts != null) {
            tts.shutdown();
            tts = null;
        }
        if (instance == this) instance = null;
        super.handleOnDestroy();
    }

    private void startOpenRecognizer() {
        if (openListening || !"open".equals(desiredMode)) return;
        if (!HeyJarvisListen.available(getContext())) return;
        if (openRecognizer == null) {
            openRecognizer = HeyJarvisListen.createRecognizer(getContext(), openListener());
        }
        try {
            listen.beginListening(openRecognizer, getContext());
        } catch (RuntimeException e) {
            openListening = false;
        }
    }

    private RecognitionListener openListener() {
        return new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {
                openListening = true;
                listen.restoreBeep(getContext());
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
                openListening = false;
                listen.restoreBeep(getContext());
                if ("open".equals(desiredMode)) scheduleOpenRestart(error);
            }

            @Override
            public void onResults(Bundle results) {
                openListening = false;
                listen.restoreBeep(getContext());
                if (maybeWakeFromBundle(results)) return;
                if ("open".equals(desiredMode) && openRecognizer != null) scheduleOpenRestart(0);
            }

            @Override
            public void onPartialResults(Bundle partialResults) {
                if (maybeWakeFromBundle(partialResults)) return;
            }

            @Override
            public void onEvent(int eventType, Bundle params) {}
        };
    }

    private boolean maybeWakeFromBundle(Bundle bundle) {
        if (!HeyJarvisListen.bundleHasWake(bundle)) return false;
        long now = android.os.SystemClock.elapsedRealtime();
        if (now - lastWakeAt < 2000) return true;
        lastWakeAt = now;
        stopOpenRecognizer(false);
        notifyListeners("wake", new JSObject());
        return true;
    }

    private void scheduleOpenRestart(int error) {
        mainHandler.removeCallbacks(restartOpen);
        mainHandler.postDelayed(restartOpen, HeyJarvisListen.restartDelay(error));
    }

    private void stopOpenRecognizer(boolean destroy) {
        openListening = false;
        mainHandler.removeCallbacks(restartOpen);
        listen.restoreBeep(getContext());
        if (openRecognizer == null) return;
        try {
            openRecognizer.cancel();
            if (destroy) {
                openRecognizer.destroy();
                openRecognizer = null;
            }
        } catch (RuntimeException ignored) {
            if (destroy) openRecognizer = null;
        }
    }

    private boolean hasMic() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED;
    }

    private JSObject micStates() {
        JSObject permissionsResultJSON = new JSObject();
        Map<String, com.getcapacitor.PermissionState> permissionsResult = getPermissionStates();
        for (Map.Entry<String, com.getcapacitor.PermissionState> entry : permissionsResult.entrySet()) {
            permissionsResultJSON.put(entry.getKey(), entry.getValue());
        }
        return permissionsResultJSON;
    }
}