package com.allyouneed.app;

import android.os.CancellationSignal;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.util.concurrent.Executors;

/**
 * In-app Google account picker (Credential Manager + Play Services). Returns an ID token whose
 * audience is the web OAuth client id (serverClientId). Google refuses OAuth inside a WebView.
 */
@CapacitorPlugin(name = "GoogleSignIn")
public class GoogleSignInPlugin extends Plugin {

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", getActivity() != null);
        call.resolve(ret);
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        String serverClientId = call.getString("serverClientId");
        if (serverClientId == null || serverClientId.isEmpty()) {
            call.reject("serverClientId is required");
            return;
        }
        if (getActivity() == null) {
            call.reject("Activity not available");
            return;
        }

        call.setKeepAlive(true);

        GetGoogleIdOption googleIdOption =
            new GetGoogleIdOption.Builder()
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(serverClientId)
                .build();

        GetCredentialRequest request =
            new GetCredentialRequest.Builder().addCredentialOption(googleIdOption).build();

        CredentialManager credentialManager = CredentialManager.create(getContext());
        CancellationSignal cancellationSignal = new CancellationSignal();

        credentialManager.getCredentialAsync(
            getActivity(),
            request,
            cancellationSignal,
            Executors.newSingleThreadExecutor(),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse response) {
                    if (getActivity() == null) {
                        call.reject("Activity gone");
                        return;
                    }
                    getActivity().runOnUiThread(() -> resolveIdToken(call, response));
                }

                @Override
                public void onError(GetCredentialException e) {
                    if (getActivity() == null) {
                        call.reject("Activity gone");
                        return;
                    }
                    String msg = e.getMessage();
                    getActivity().runOnUiThread(() -> call.reject(msg != null ? msg : "Google sign-in failed"));
                }
            });
    }

    private void resolveIdToken(PluginCall call, GetCredentialResponse response) {
        Credential credential = response.getCredential();
        if (!(credential instanceof CustomCredential)) {
            call.reject("Unexpected credential type");
            return;
        }
        CustomCredential customCredential = (CustomCredential) credential;
        if (!GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(customCredential.getType())) {
            call.reject("Unexpected credential type");
            return;
        }
        try {
            GoogleIdTokenCredential googleCred = GoogleIdTokenCredential.createFrom(customCredential.getData());
            JSObject ret = new JSObject();
            ret.put("idToken", googleCred.getIdToken());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not read Google ID token");
        }
    }
}