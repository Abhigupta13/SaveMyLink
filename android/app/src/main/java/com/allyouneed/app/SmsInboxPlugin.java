package com.allyouneed.app;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.provider.Telephony;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.Map;

@CapacitorPlugin(
    name = "SmsInbox",
    permissions = {
        @Permission(strings = { Manifest.permission.READ_SMS, Manifest.permission.RECEIVE_SMS }, alias = "sms")
    }
)
public class SmsInboxPlugin extends Plugin {

    private BroadcastReceiver smsReceiver;
    private boolean listening;

    /**
     * Capacitor's generic requestPermissions() resolves through a PermissionCallback on the plugin
     * class. Defining our own callback here avoids a silent reject on some WebView builds.
     */
    @PluginMethod
    public void requestSmsAccess(PluginCall call) {
        if (hasReadSmsPermission() && hasReceiveSmsPermission()) {
            call.resolve(resolveSmsPermStates());
            return;
        }
        requestPermissionForAlias("sms", call, "smsPermissionCallback");
    }

    @PermissionCallback
    private void smsPermissionCallback(PluginCall call) {
        call.resolve(resolveSmsPermStates());
    }

    private JSObject resolveSmsPermStates() {
        JSObject permissionsResultJSON = new JSObject();
        Map<String, PermissionState> permissionsResult = getPermissionStates();
        for (Map.Entry<String, PermissionState> entry : permissionsResult.entrySet()) {
            permissionsResultJSON.put(entry.getKey(), entry.getValue());
        }
        return permissionsResultJSON;
    }

    @PluginMethod
    public void listInbox(PluginCall call) {
        if (!hasReadSmsPermission()) {
            call.reject("SMS permission not granted");
            return;
        }

        int limit = call.getInt("limit", 100);
        if (limit < 1) limit = 1;
        if (limit > 500) limit = 500;

        JSArray rows;
        try {
            rows = readInboxRows(Telephony.Sms.Inbox.CONTENT_URI, null, null, limit);
            if (rows.length() == 0) {
                String selection = "type = ?";
                String[] args = new String[] { String.valueOf(Telephony.Sms.MESSAGE_TYPE_INBOX) };
                rows = readInboxRows(Telephony.Sms.CONTENT_URI, selection, args, limit);
            }
        } catch (SecurityException e) {
            call.reject("SMS permission not granted");
            return;
        }

        JSObject ret = new JSObject();
        ret.put("messages", rows);
        call.resolve(ret);
    }

    @PluginMethod
    public void startListening(PluginCall call) {
        if (!hasReceiveSmsPermission()) {
            call.reject("SMS permission not granted");
            return;
        }
        registerSmsReceiver();
        call.resolve();
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        unregisterSmsReceiver();
        call.resolve();
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("Could not open app settings");
        }
    }

    @Override
    protected void handleOnDestroy() {
        unregisterSmsReceiver();
        super.handleOnDestroy();
    }

    private JSArray readInboxRows(Uri uri, String selection, String[] selectionArgs, int limit)
        throws SecurityException {
        JSArray rows = new JSArray();
        String[] projection = new String[] { "_id", "address", "body", "date", "read" };
        String sort = "date DESC";

        try (Cursor cursor =
            getContext().getContentResolver().query(uri, projection, selection, selectionArgs, sort)) {
            if (cursor == null) {
                return rows;
            }
            int n = 0;
            while (cursor.moveToNext() && n < limit) {
                try {
                    JSObject row = new JSObject();
                    row.put("id", String.valueOf(cursor.getLong(cursor.getColumnIndexOrThrow("_id"))));
                    String address = cursor.getString(cursor.getColumnIndexOrThrow("address"));
                    String body = cursor.getString(cursor.getColumnIndexOrThrow("body"));
                    row.put("address", address != null ? address : "");
                    row.put("body", body != null ? body : "");
                    row.put("date", cursor.getLong(cursor.getColumnIndexOrThrow("date")));
                    row.put("read", cursor.getInt(cursor.getColumnIndexOrThrow("read")) == 1);
                    rows.put(row);
                    n++;
                } catch (RuntimeException ignored) {
                    // Skip one bad row instead of failing the whole inbox.
                }
            }
        } catch (RuntimeException e) {
            if (e instanceof SecurityException) throw (SecurityException) e;
        }
        return rows;
    }

    private boolean hasReadSmsPermission() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_SMS)
            == android.content.pm.PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasReceiveSmsPermission() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECEIVE_SMS)
            == android.content.pm.PackageManager.PERMISSION_GRANTED;
    }

    private void registerSmsReceiver() {
        if (listening) return;
        smsReceiver =
            new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    if (Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) {
                        notifyListeners("smsReceived", new JSObject());
                    }
                }
            };
        IntentFilter filter = new IntentFilter(Telephony.Sms.Intents.SMS_RECEIVED_ACTION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.registerReceiver(getContext(), smsReceiver, filter, ContextCompat.RECEIVER_EXPORTED);
        } else {
            getContext().registerReceiver(smsReceiver, filter);
        }
        listening = true;
    }

    private void unregisterSmsReceiver() {
        if (!listening || smsReceiver == null) return;
        try {
            getContext().unregisterReceiver(smsReceiver);
        } catch (IllegalArgumentException ignored) {
            // Already gone.
        }
        smsReceiver = null;
        listening = false;
    }
}