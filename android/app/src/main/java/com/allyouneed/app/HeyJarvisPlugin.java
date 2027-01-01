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
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.Map;

@CapacitorPlugin(
    name = "HeyJarvis",
    permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone") }
)
public class HeyJarvisPlugin extends Plugin {

    private static HeyJarvisPlugin instance;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private String activeMode = "off";
    private SpeechRecognizer openRecognizer;
    private boolean openListening;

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
                    stopInternal();
                    activeMode = mode;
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
                    activeMode = "off";
                    String msg = e.getMessage();
                    call.reject(msg != null && !msg.isEmpty() ? msg : "Could not start listening");
                }
            });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        onMain(
            () -> {
                stopInternal();
                call.resolve();
            });
    }

    private void onMain(Runnable work) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            work.run();
            return;
        }
        mainHandler.post(work);
    }

    private void stopInternal() {
        activeMode = "off";
        stopOpenRecognizer();
        getContext().stopService(new Intent(getContext(), HeyJarvisService.class));
    }

    @Override
    protected void handleOnPause() {
        if ("open".equals(activeMode)) stopOpenRecognizer();
    }

    @Override
    protected void handleOnResume() {
        if ("open".equals(activeMode)) startOpenRecognizer();
    }

    @Override
    protected void handleOnDestroy() {
        stopInternal();
        if (instance == this) instance = null;
        super.handleOnDestroy();
    }

    private void startOpenRecognizer() {
        if (openListening || !"open".equals(activeMode)) return;
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) return;
        if (openRecognizer != null) {
            try {
                openRecognizer.destroy();
            } catch (RuntimeException ignored) {
            }
        }
        openRecognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
        openRecognizer.setRecognitionListener(
            new RecognitionListener() {
                @Override
                public void onReadyForSpeech(Bundle params) {
                    openListening = true;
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
                    if ("open".equals(activeMode)) onMain(() -> startOpenRecognizer());
                }

                @Override
                public void onResults(Bundle results) {
                    openListening = false;
                    checkBundle(results);
                    if ("open".equals(activeMode)) onMain(() -> startOpenRecognizer());
                }

                @Override
                public void onPartialResults(Bundle partialResults) {
                    checkBundle(partialResults);
                }

                @Override
                public void onEvent(int eventType, Bundle params) {}
            });

        Intent listenIntent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        listenIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        listenIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN");
        listenIntent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        try {
            openRecognizer.startListening(listenIntent);
        } catch (RuntimeException e) {
            openListening = false;
        }
    }

    private void checkBundle(Bundle bundle) {
        if (bundle == null) return;
        ArrayList<String> matches = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (matches == null) return;
        for (String text : matches) {
            if (HeyJarvisMatcher.matches(text)) {
                stopOpenRecognizer();
                notifyListeners("wake", new JSObject());
                return;
            }
        }
    }

    private void stopOpenRecognizer() {
        openListening = false;
        if (openRecognizer != null) {
            try {
                openRecognizer.cancel();
                openRecognizer.destroy();
            } catch (RuntimeException ignored) {
            }
            openRecognizer = null;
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