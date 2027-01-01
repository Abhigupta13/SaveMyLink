package com.allyouneed.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.speech.RecognizerIntent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.ModelDownloadListener;
import android.speech.RecognitionListener;
import android.speech.RecognitionSupport;
import android.speech.RecognitionSupportCallback;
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
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executor;

@CapacitorPlugin(
    name = "HeyJarvis",
    permissions = {
        @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone"),
        @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications"),
    }
)
public class HeyJarvisPlugin extends Plugin {

    private static HeyJarvisPlugin instance;
    private static volatile boolean activityResumed = true;
    private static volatile boolean pendingWake;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Executor mainExecutor = mainHandler::post;
    private final HeyJarvisListen listen = new HeyJarvisListen();
    private final Runnable restartOpen = () -> startOpenRecognizer();
    /** What Profile asked for — survives pause without calling it "off". */
    private String desiredMode = "off";
    private SpeechRecognizer openRecognizer;
    private boolean openListening;
    private boolean openStarting;
    private long lastWakeAt;
    private TextToSpeech tts;
    private boolean ttsReady;
    private PluginCall pendingSpeakCall;

    @Override
    public void load() {
        instance = this;
        if (pendingWake) {
            pendingWake = false;
            notifyListeners("wake", new JSObject());
        }
    }

    static boolean isActivityForeground() {
        return activityResumed;
    }

    static void fireWake(Context context) {
        if (instance != null) {
            pendingWake = false;
            instance.notifyListeners("wake", new JSObject());
        } else {
            pendingWake = true;
        }
    }

    static void consumeJarvisIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        boolean jarvis = intent.getBooleanExtra("open_jarvis", false);
        if (data != null) {
            String host = data.getHost();
            String path = data.getPath();
            if ("jarvis".equalsIgnoreCase(host)) jarvis = true;
            if (path != null && path.replace("/", "").equalsIgnoreCase("jarvis")) jarvis = true;
        }
        if (!jarvis) return;
        if (intent.getBooleanExtra("jarvis_consumed", false)) return;
        intent.putExtra("jarvis_consumed", true);
        fireWake(null);
    }

    static void fireStopped(Context context) {
        if (instance != null) {
            instance.notifyListeners("stopped", new JSObject());
        }
    }

    static void fireUnavailable(String reason) {
        if (instance == null) return;
        JSObject payload = new JSObject();
        payload.put("reason", reason);
        instance.notifyListeners("unavailable", payload);
    }

    @PluginMethod
    public void getListeningMode(PluginCall call) {
        JSObject out = new JSObject();
        out.put("mode", activeMode());
        call.resolve(out);
    }

    @PluginMethod
    public void getWakeStatus(PluginCall call) {
        JSObject out = new JSObject();
        String active = activeMode();
        out.put("listening", !"off".equals(active));
        out.put("mode", active);
        if (!HeyJarvisListen.onDeviceWakeAvailable(getContext())) {
            out.put("reason", "android");
        } else if (!hasMic()) {
            out.put("reason", "mic");
        }
        call.resolve(out);
    }

    @PluginMethod
    public void downloadWakeModel(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33) {
            call.reject("Voice download needs Android 13 or newer");
            return;
        }
        if (!HeyJarvisListen.onDeviceWakeAvailable(getContext())) {
            call.reject("On-device speech not available");
            return;
        }
        onMain(
            () -> {
                SpeechRecognizer rec = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
                Intent intent = listen.intent();
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, listen.currentLanguage());
                rec.triggerModelDownload(
                    intent,
                    mainExecutor,
                    new ModelDownloadListener() {
                        @Override
                        public void onScheduled() {}

                        @Override
                        public void onProgress(int completedPercent) {}

                        @Override
                        public void onSuccess() {
                            rec.destroy();
                            mainHandler.post(
                                () -> {
                                    call.resolve();
                                    if ("open".equals(desiredMode)) startOpenRecognizer();
                                });
                        }

                        @Override
                        public void onError(int error) {
                            rec.destroy();
                            mainHandler.post(() -> call.reject("Download failed (" + error + ")"));
                        }
                    });
            });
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
        if (!HeyJarvisListen.onDeviceWakeAvailable(getContext())) {
            fireUnavailable("android");
            call.reject("Hey Jarvis needs Android 12 or newer");
            return;
        }
        onMain(
            () -> {
                try {
                    if (mode.equals(activeMode())) {
                        call.resolve();
                        return;
                    }
                    if ("running".equals(mode) && Build.VERSION.SDK_INT >= 33 && !hasNotifications()) {
                        requestPermissionForAlias("notifications", call, "notificationStartCallback");
                        pendingStartMode = mode;
                        return;
                    }
                    beginStart(mode, call);
                } catch (RuntimeException e) {
                    String msg = e.getMessage();
                    call.reject(msg != null && !msg.isEmpty() ? msg : "Could not start listening");
                }
            });
    }

    private String pendingStartMode;
    private PluginCall pendingStartResolve;
    private final Runnable startTimeout = this::timeoutStart;

    @PermissionCallback
    private void notificationStartCallback(PluginCall call) {
        if (!hasNotifications()) {
            call.reject("Allow notifications for Keep listening");
            return;
        }
        String mode = pendingStartMode != null ? pendingStartMode : "running";
        pendingStartMode = null;
        try {
            beginStart(mode, call);
        } catch (RuntimeException e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Could not start listening");
        }
    }

    private void beginStart(String mode, PluginCall call) {
        if ("running".equals(desiredMode)) {
            getContext().stopService(new Intent(getContext(), HeyJarvisService.class));
        }
        stopOpenRecognizer(true);
        listen.resetLanguage();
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
        holdStart(call);
        launchOpenRecognizer(null);
    }

    private void holdStart(PluginCall call) {
        if (pendingStartResolve != null) {
            pendingStartResolve.resolve();
            pendingStartResolve = null;
        }
        pendingStartResolve = call;
        mainHandler.removeCallbacks(startTimeout);
        mainHandler.postDelayed(startTimeout, 8000);
    }

    private void timeoutStart() {
        finishStart(false, "Could not start listening");
    }

    private void finishStart(boolean ok, String err) {
        mainHandler.removeCallbacks(startTimeout);
        PluginCall held = pendingStartResolve;
        pendingStartResolve = null;
        if (held == null) return;
        if (ok) held.resolve();
        else held.reject(err != null ? err : "Could not start listening");
    }

    @PluginMethod
    public void stop(PluginCall call) {
        onMain(
            () -> {
                desiredMode = "off";
                finishStart(false, "Stopped");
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

    private String activeMode() {
        if ("running".equals(desiredMode) && HeyJarvisService.isRunning()) return "running";
        if ("open".equals(desiredMode) && openListening) return "open";
        return "off";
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

    private void onMain(Runnable work) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            work.run();
            return;
        }
        mainHandler.post(work);
    }

    @Override
    protected void handleOnPause() {
        activityResumed = false;
        if ("open".equals(desiredMode)) stopOpenRecognizer(false);
    }

    @Override
    protected void handleOnResume() {
        activityResumed = true;
        consumeJarvisIntent(getActivity() != null ? getActivity().getIntent() : null);
        if (pendingWake) {
            pendingWake = false;
            notifyListeners("wake", new JSObject());
        }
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

    private boolean launchOpenRecognizer(PluginCall resolveCall) {
        if (Build.VERSION.SDK_INT >= 33) {
            checkModelThenStart(resolveCall);
            return true;
        }
        startOpenRecognizer();
        if (!openStarting && !openListening) {
            fireUnavailable("model");
            if (resolveCall != null) resolveCall.reject("Voice model not ready");
            return false;
        }
        if (resolveCall != null) resolveCall.resolve();
        return true;
    }

    private void checkModelThenStart(PluginCall resolveCall) {
        if (openRecognizer == null) {
            openRecognizer = HeyJarvisListen.createOnDeviceRecognizer(getContext(), openListener());
        }
        if (openRecognizer == null) {
            fireUnavailable("android");
            if (resolveCall != null) resolveCall.reject("On-device speech not available");
            return;
        }
        Intent probe = listen.intent();
        openRecognizer.checkRecognitionSupport(
            probe,
            mainExecutor,
            new RecognitionSupportCallback() {
                @Override
                public void onSupportResult(RecognitionSupport recognitionSupport) {
                    mainHandler.post(
                        () -> {
                            android.util.Log.i(
                                "HeyJarvis",
                                "support installed=" + recognitionSupport.getInstalledOnDeviceLanguages());
                            if (!modelReady(recognitionSupport)) {
                                fireUnavailable("model");
                                finishStart(false, "Voice model not ready");
                                if (resolveCall != null) resolveCall.reject("Voice model not ready");
                                return;
                            }
                            pickInstalledLanguage(recognitionSupport);
                            startOpenRecognizer();
                            if (!openListening && !openStarting) {
                                finishStart(false, "Could not start listening");
                                if (resolveCall != null) resolveCall.reject("Could not start listening");
                            }
                        });
                }

                @Override
                public void onError(int error) {
                    mainHandler.post(
                        () -> {
                            // Inconclusive support check — try listening; fatal errors still surface later.
                            startOpenRecognizer();
                            if (!openListening && !openStarting) {
                                finishStart(false, "Could not start listening");
                                if (resolveCall != null) resolveCall.reject("Could not start listening");
                            }
                        });
                }
            });
    }

    private static String foldLang(String tag) {
        return tag == null ? "" : tag.replace('_', '-').toLowerCase(Locale.ROOT);
    }

    private static boolean isEnglish(String have) {
        String a = foldLang(have);
        return a.equals("en") || a.startsWith("en-");
    }

    private static boolean modelReady(RecognitionSupport support) {
        if (support == null) return true;
        List<String> installed = support.getInstalledOnDeviceLanguages();
        if (installed == null || installed.isEmpty()) return true;
        for (String have : installed) {
            if (isEnglish(have)) return true;
        }
        return false;
    }

    private void pickInstalledLanguage(RecognitionSupport support) {
        if (support == null) return;
        List<String> installed = support.getInstalledOnDeviceLanguages();
        if (installed == null) return;
        for (String have : installed) {
            if (isEnglish(have)) {
                listen.setLanguage(have);
                return;
            }
        }
    }

    private void startOpenRecognizer() {
        if (openListening || openStarting) return;
        if (!"open".equals(desiredMode)) return;
        if (!HeyJarvisListen.onDeviceWakeAvailable(getContext())) {
            fireUnavailable("android");
            return;
        }
        if (!hasMic()) {
            fireUnavailable("mic");
            return;
        }
        if (openRecognizer == null) {
            openRecognizer = HeyJarvisListen.createOnDeviceRecognizer(getContext(), openListener());
        }
        if (openRecognizer == null) {
            fireUnavailable("android");
            return;
        }
        openStarting = true;
        try {
            listen.beginListening(openRecognizer, getContext());
        } catch (RuntimeException e) {
            openListening = false;
            openStarting = false;
            scheduleOpenRestart(0);
        }
    }

    private RecognitionListener openListener() {
        return new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {
                openListening = true;
                openStarting = false;
                listen.restoreBeep(getContext());
                finishStart(true, null);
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
                android.util.Log.i("HeyJarvis", "open error=" + error);
                openListening = false;
                openStarting = false;
                listen.restoreBeep(getContext());
                if (HeyJarvisListen.isFatalError(error)) {
                    if (listen.advanceLanguage() && "open".equals(desiredMode)) {
                        stopOpenRecognizer(true);
                        scheduleOpenRestart(0);
                        return;
                    }
                    String reason = error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "mic" : "model";
                    fireUnavailable(reason);
                    finishStart(false, reason.equals("mic") ? "Microphone permission not granted" : "Voice model not ready");
                    return;
                }
                if ("open".equals(desiredMode)) scheduleOpenRestart(error);
            }

            @Override
            public void onResults(Bundle results) {
                openListening = false;
                openStarting = false;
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
        long delay = HeyJarvisListen.restartDelay(error);
        if (delay < 0) return;
        mainHandler.postDelayed(restartOpen, delay);
    }

    private void stopOpenRecognizer(boolean destroy) {
        openListening = false;
        openStarting = false;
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

    private boolean hasNotifications() {
        if (Build.VERSION.SDK_INT < 33) return true;
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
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