package com.questline.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.net.VpnService;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

import com.wails.app.WailsBridge;

import java.io.ByteArrayInputStream;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/** The only screen: a page that fills it. Everything on the page is in frontend/, and what it asks for is in Go. */
public final class MainActivity extends Activity {
    private static final String TAG = "Questline";
    /** Where the page believes it comes from. Nothing is ever sent there. */
    private static final String HOST = "wails.localhost";
    private static final int CHOOSE = 1;
    private static final int GUARD = 2;

    private WailsBridge bridge;
    private FrameLayout frame;
    private WebView page;
    private ValueCallback<Uri[]> choosing;
    private ConnectivityManager networks;
    private Network network;
    /** What the bars of the phone cover, as the page reads it. */
    private volatile String covered = "[0,0,0,0]";

    private final ConnectivityManager.NetworkCallback moves = new ConnectivityManager.NetworkCallback() {
        @Override
        public void onAvailable(Network to) {
            runOnUiThread(() -> moved(to));
        }
    };

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        bridge = WailsBridge.get(this);
        networks = getSystemService(ConnectivityManager.class);
        network = networks.getActiveNetwork();
        frame = new FrameLayout(this);
        setContentView(frame);
        fillScreen();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        takeLogin(getIntent());
        open();
        NetworkService.resume(this);
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"}) // The page is part of the app, and stays the only one.
    private void open() {
        page = new WebView(this);
        page.setBackgroundColor(getColor(R.color.background));
        page.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = page.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setTextZoom(100); // The page is as tight as a control panel, and falls apart with larger letters.
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        page.setWebViewClient(new Client());
        page.setWebChromeClient(new Chrome());
        page.addJavascriptInterface(new Phone(), "phone");
        bridge.show(page);
        frame.addView(page);
        page.loadUrl("https://" + HOST + "/");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        takeLogin(intent);
    }

    /** The browser opens the app with a login. Any app could, so Go checks that it is the one that was asked for. */
    private void takeLogin(Intent intent) {
        if (!Intent.ACTION_VIEW.equals(intent.getAction())) return;
        String state = intent.getStringExtra("state");
        String token = intent.getStringExtra("token");
        setIntent(new Intent());
        if (state == null || token == null) return;
        try {
            bridge.vault().set("link", state + " " + token);
        } catch (Exception e) {
            Log.e(TAG, "the login can't be kept", e);
            return;
        }
        bridge.emit("link");
    }

    @Override
    protected void onStart() {
        super.onStart();
        // Another network may have come along while nobody looked.
        Network now = networks.getActiveNetwork();
        if (now != null) moved(now);
        networks.registerDefaultNetworkCallback(moves);
    }

    @Override
    protected void onResume() {
        super.onResume();
        page.onResume();
        bridge.resumed();
        Installer.resumed(this);
    }

    @Override
    protected void onPause() {
        page.onPause();
        super.onPause();
    }

    @Override
    protected void onStop() {
        networks.unregisterNetworkCallback(moves);
        super.onStop();
        // Installing ends the app, so not while the user is only away to choose a picture or to log in.
        if (choosing == null && !bridge.away()) Installer.quietly(this);
    }

    @Override
    protected void onDestroy() {
        close();
        super.onDestroy();
    }

    private void close() {
        bridge.show(null);
        frame.removeAllViews();
        page.destroy();
    }

    private void moved(Network to) {
        if (Objects.equals(network, to)) return;
        network = to;
        bridge.networkChanged();
    }

    /** The page reaches below the bars of the phone, and leaves them room by itself. Only a keyboard pushes it up. */
    @SuppressWarnings("deprecation") // Android 10 has no other way.
    private void fillScreen() {
        getWindow().setNavigationBarContrastEnforced(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            frame.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        frame.setOnApplyWindowInsetsListener((view, all) -> {
            int top, right, bottom, left, keyboard = 0;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Insets bars = all.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                top = bars.top;
                right = bars.right;
                bottom = bars.bottom;
                left = bars.left;
                // With a real keyboard there is only a strip, which covers no more than the bars do.
                int typing = all.getInsets(WindowInsets.Type.ime()).bottom;
                if (typing > bottom) keyboard = typing;
            } else {
                top = all.getSystemWindowInsetTop();
                right = all.getSystemWindowInsetRight();
                bottom = all.getStableInsetBottom();
                left = all.getSystemWindowInsetLeft();
                if (all.getSystemWindowInsetBottom() > bottom) keyboard = all.getSystemWindowInsetBottom();
            }
            view.setPadding(0, 0, 0, keyboard);
            float density = getResources().getDisplayMetrics().density;
            covered = String.format(Locale.ROOT, "[%.2f,%.2f,%.2f,%.2f]", top / density, right / density, (keyboard > 0 ? 0 : bottom) / density, left / density);
            page.evaluateJavascript("window.questline?.cover(" + covered + ")", null);
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? WindowInsets.CONSUMED : all.consumeSystemWindowInsets();
        });
    }

    /** Goes back within the page, and out of the app when there is nowhere to go. */
    private void back() {
        page.evaluateJavascript("window.questline?.back()", went -> {
            if (!"true".equals(went)) moveTaskToBack(true);
        });
    }

    @Override
    @SuppressLint("GestureBackNavigation") // Newer phones call back() without it.
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        back();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == GUARD && result == RESULT_OK) NetworkService.begin(this);
        if (request != CHOOSE || choosing == null) return;
        choosing.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        choosing = null;
    }

    /** What the page can ask of the phone, as window.phone. */
    private final class Phone {
        @JavascriptInterface
        public String covered() {
            return covered;
        }

        /** Makes what is on the bars of the phone readable on a light or a dark page. */
        @JavascriptInterface
        @SuppressWarnings("deprecation") // Android 10 has no other way.
        public void look(boolean light) {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    int dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    WindowInsetsController bars = getWindow().getInsetsController();
                    if (bars != null) bars.setSystemBarsAppearance(light ? dark : 0, dark);
                } else {
                    int dark = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    int now = frame.getSystemUiVisibility();
                    frame.setSystemUiVisibility(light ? now | dark : now & ~dark);
                }
            });
        }

        /** Lets the finger feel that something was picked up. */
        @JavascriptInterface
        public void tick() {
            runOnUiThread(() -> page.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS));
        }

        /** What the restrictors may do on this phone, as JSON. */
        @JavascriptInterface
        public String allowed() {
            return String.format(Locale.ROOT, "{\"network\":%b,\"apps\":%b,\"close\":%b}", NetworkService.enabled, Screen.allowed(MainActivity.this), Settings.canDrawOverlays(MainActivity.this));
        }

        /** Takes the user to where they can allow one of these. */
        @JavascriptInterface
        public void allow(String what) {
            runOnUiThread(() -> {
                Uri self = Uri.parse("package:" + getPackageName());
                switch (what) {
                    case "network":
                        Intent question = VpnService.prepare(MainActivity.this);
                        if (question == null) NetworkService.begin(MainActivity.this);
                        else startActivityForResult(question, GUARD);
                        break;
                    case "apps":
                        startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS));
                        break;
                    case "close":
                        startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, self));
                        break;
                    default:
                        break;
                }
            });
        }

        /** Installs the newer version that was downloaded. */
        @JavascriptInterface
        public void install() {
            runOnUiThread(() -> Installer.ask(MainActivity.this));
        }
    }

    private final class Client extends WebViewClient {
        private static final Map<String, String> TYPES = Map.ofEntries(
                Map.entry("html", "text/html"), Map.entry("js", "text/javascript"), Map.entry("css", "text/css"), Map.entry("json", "application/json"),
                Map.entry("webp", "image/webp"), Map.entry("png", "image/png"), Map.entry("jpg", "image/jpeg"), Map.entry("gif", "image/gif"),
                Map.entry("svg", "image/svg+xml"), Map.entry("woff2", "font/woff2"), Map.entry("woff", "font/woff"));

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!HOST.equals(url.getHost())) return null;
            String path = url.getEncodedPath() == null || url.getEncodedPath().isEmpty() ? "/" : url.getEncodedPath();
            byte[] file = bridge.serve(url.getEncodedQuery() == null ? path : path + "?" + url.getEncodedQuery(), request.getMethod());
            boolean found = file != null && file.length > 0;
            WebResourceResponse answer = new WebResourceResponse(found ? typeOf(path, file) : "text/plain", "utf-8", new ByteArrayInputStream(found ? file : new byte[0]));
            answer.setStatusCodeAndReasonPhrase(found ? 200 : 404, found ? "OK" : "Not Found");
            answer.setResponseHeaders(Map.of("Cache-Control", "no-cache"));
            return answer;
        }

        /** What the robot drew has the name of a painted picture, but is made of shapes. */
        private static String typeOf(String path, byte[] file) {
            if (file.length > 4 && file[0] == '<' && file[1] == 's' && file[2] == 'v' && file[3] == 'g') return "image/svg+xml";
            if (path.equals("/")) return "text/html";
            return TYPES.getOrDefault(path.substring(path.lastIndexOf('.') + 1), "application/octet-stream");
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (HOST.equals(url.getHost())) return false;
            if ("https".equals(url.getScheme()) || "http".equals(url.getScheme()) || "mailto".equals(url.getScheme())) bridge.openURL(url.toString());
            return true;
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // Android takes the memory of a page that is out of sight. A new one reads everything again.
            close();
            open();
            return true;
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public boolean onConsoleMessage(ConsoleMessage said) {
            if (BuildConfig.DEBUG) Log.d(TAG, said.messageLevel() + " " + said.message() + " (" + said.sourceId() + ":" + said.lineNumber() + ")");
            return true;
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams wanted) {
            if (choosing != null) choosing.onReceiveValue(null);
            choosing = callback;
            try {
                startActivityForResult(wanted.createIntent(), CHOOSE);
                return true;
            } catch (ActivityNotFoundException e) {
                choosing = null;
                return false;
            }
        }
    }
}
