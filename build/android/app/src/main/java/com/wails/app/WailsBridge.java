package com.wails.app;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.DisplayMetrics;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.questline.app.BuildConfig;
import com.questline.app.Vault;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The way between Java and the Go library. The package, the name of this class and those of everything that Go
 * calls are given by Wails, which looks them up by name (see application_android.go in its source). It has only
 * what this app uses.
 *
 * <p>There is one for as long as the process lives, because Go can only be started once. Activities come and go.
 */
public final class WailsBridge {
    private static final String TAG = "Questline";
    /** As long as a login may take, see loginTime in client/connection.go. */
    private static final long AWAY_MS = 5 * 60 * 1000;

    @SuppressLint("StaticFieldLeak") // It holds on to the application, and to a page only while there is one.
    private static WailsBridge only;

    private final Context context;
    private final Vault vault;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService calls = Executors.newCachedThreadPool();
    private WebView page;
    /** When something outside of the app was opened last. */
    private volatile long left;

    private static native void nativeInit(WailsBridge bridge);
    private static native void nativeOnResume();
    private static native byte[] nativeServeAsset(String path, String method, String headers);
    private static native String nativeHandleMessage(String message);
    private static native String nativeHandleRuntimeCall(String payload);
    private static native void nativeMainThreadCallback(int id);
    private static native void nativeEmitSystemEvent(String name, String json);
    private static native void nativeEmitEvent(String name, String json);

    private WailsBridge(Context context) {
        this.context = context;
        vault = new Vault(context);
    }

    /** Starts Go the first time. Call it on the main thread. */
    public static WailsBridge get(Context context) {
        if (only == null) {
            System.loadLibrary("wails");
            only = new WailsBridge(context.getApplicationContext());
            nativeInit(only);
        }
        return only;
    }

    public Vault vault() {
        return vault;
    }

    /** Shows what Go has to say on a page, or nowhere if it is null. */
    @SuppressLint("JavascriptInterface")
    public void show(WebView on) {
        page = on;
        if (on != null) on.addJavascriptInterface(new Page(), "wails");
    }

    /** Asks Go for a file, or for a picture from the server. This takes as long as the server does. */
    public byte[] serve(String path, String method) {
        return nativeServeAsset(path, method, "{}");
    }

    public void resumed() {
        nativeOnResume();
    }

    public void networkChanged() {
        nativeEmitSystemEvent("android:NetworkChanged", "{}");
    }

    public void emit(String name) {
        nativeEmitEvent(name, "{}");
    }

    /** Whether the app has just sent the user elsewhere, such as to a login, and expects them back. */
    public boolean away() {
        return left != 0 && SystemClock.elapsedRealtime() - left < AWAY_MS;
    }

    /** Opens something outside of the app. */
    public void openURL(String url) {
        left = SystemClock.elapsedRealtime();
        try {
            context.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException e) {
            Log.w(TAG, "nothing can open this", e);
        }
    }

    // What follows is called by Go.

    public void executeJavaScript(String js) {
        main.post(() -> {
            if (page != null) page.evaluateJavascript(js, null);
        });
    }

    public boolean isMainThread() {
        return Looper.myLooper() == Looper.getMainLooper();
    }

    public void runOnMainThread(int id) {
        main.post(() -> nativeMainThreadCallback(id));
    }

    public boolean isDarkMode() {
        return (context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    public String getScreenInfoJson() throws JSONException {
        DisplayMetrics screen = context.getResources().getDisplayMetrics();
        return new JSONObject().put("widthPx", screen.widthPixels).put("heightPx", screen.heightPixels).put("density", screen.density).toString();
    }

    public String getStoragePath() {
        return context.getFilesDir().getAbsolutePath();
    }

    public String secureSet(String json) {
        try {
            JSONObject in = new JSONObject(json);
            vault.set(in.getString("key"), in.getString("value"));
            return "{\"ok\":true}";
        } catch (Exception e) {
            return refused(e);
        }
    }

    public String secureGet(String name) {
        try {
            String value = vault.get(name);
            return new JSONObject().put("ok", true).put("found", value != null).put("value", value == null ? "" : value).toString();
        } catch (Exception e) {
            return refused(e);
        }
    }

    public String secureDelete(String name) {
        vault.remove(name);
        return "{\"ok\":true}";
    }

    private static String refused(Exception e) {
        Log.e(TAG, "the vault doesn't open", e);
        return "{\"ok\":false,\"error\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}";
    }

    /** What the Wails runtime in the page talks to, as window.wails. */
    private final class Page {
        @JavascriptInterface
        public String invoke(String message) {
            return nativeHandleMessage(message);
        }

        /** The body of a request never leaves the page, so calls come this way instead. */
        @JavascriptInterface
        public void invokeAsync(String id, String payload) {
            calls.execute(() -> {
                String answer = nativeHandleRuntimeCall(payload);
                executeJavaScript("window._wailsAndroidCallback?.(" + JSONObject.quote(id) + "," + JSONObject.quote(answer == null ? "" : answer) + ",null)");
            });
        }

        @JavascriptInterface
        public String platform() {
            return "android";
        }

        @JavascriptInterface
        public boolean isDebug() {
            return BuildConfig.DEBUG;
        }
    }
}
