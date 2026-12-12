package com.allyouneed.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private volatile boolean busy;

    @PluginMethod
    public void install(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("Missing update URL");
            return;
        }
        if (busy) {
            call.reject("An update is already in progress");
            return;
        }
        if (!ApkInstaller.isAllowedInstallUrl(getContext(), url)) {
            call.reject("This update link is not from ALL you need.");
            return;
        }
        busy = true;
        call.setKeepAlive(true);
        ApkInstaller.ProgressListener listener =
            new ApkInstaller.ProgressListener() {
                @Override
                public void onProgress(int percent) {
                    JSObject data = new JSObject();
                    data.put("percent", percent);
                    notifyListeners("progress", data);
                }

                @Override
                public void onInstallPrompt() {
                    busy = false;
                    call.resolve();
                }

                @Override
                public void onError(String message) {
                    busy = false;
                    if ("NEED_INSTALL_PERMISSION".equals(message)) {
                        JSObject data = new JSObject();
                        data.put("status", "needPermission");
                        call.resolve(data);
                        return;
                    }
                    call.reject(message);
                }
            };
        ApkInstaller.startInstall(getActivity(), url, listener);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        ApkInstaller.resumePendingInstall(
            getActivity(),
            new ApkInstaller.ProgressListener() {
                @Override
                public void onProgress(int percent) {
                    JSObject data = new JSObject();
                    data.put("percent", percent);
                    notifyListeners("progress", data);
                }

                @Override
                public void onInstallPrompt() {}

                @Override
                public void onError(String message) {
                    if (!"NEED_INSTALL_PERMISSION".equals(message)) {
                        JSObject data = new JSObject();
                        data.put("message", message);
                        notifyListeners("error", data);
                    }
                }
            });
    }
}