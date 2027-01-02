package com.questline.app;

import android.accessibilityservice.AccessibilityService;
import android.app.KeyguardManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;

import com.wails.app.WailsBridge;

import org.json.JSONArray;
import org.json.JSONException;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Tells Go which apps are on the screen, and puts away those that have no time left. The user turns it on in the
 * settings for accessibility. What counts as what, and how much time is left, is up to restrictors/ alone.
 */
public final class RestrictorService extends AccessibilityService {
    static volatile boolean enabled;
    private static final int EVERY_MS = 500;
    private static final int ASLEEP_MS = 3000;
    /** Where browsers show the address, by the name of the view. */
    private static final String[] BARS = {"url_bar", "mozac_browser_toolbar_url_view", "location_bar_edit_text", "url_field", "omnibarTextInput"};
    private static final Set<String> BROWSERS = Set.of(
            "com.android.chrome", "com.chrome.beta", "com.chrome.dev", "com.chrome.canary", "com.brave.browser", "com.brave.browser_beta",
            "com.microsoft.emmx", "com.sec.android.app.sbrowser", "com.vivaldi.browser", "com.kiwibrowser.browser", "com.opera.browser",
            "com.duckduckgo.mobile.android", "org.mozilla.firefox", "org.mozilla.firefox_beta", "org.mozilla.fenix", "org.mozilla.focus");

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService asking = Executors.newSingleThreadExecutor();
    /** What each browser showed last. Its address is out of sight while a page is scrolled or fills the screen. */
    private final Map<String, String> hosts = new HashMap<>();
    private final Runnable tick = this::look;
    private WailsBridge bridge;
    private boolean waiting;

    /** One app on the screen. There can be several, next to each other or in a small window above the rest. */
    private static final class Shown {
        final String app;
        final String host;
        final boolean small;

        Shown(String app, String host, boolean small) {
            this.app = app;
            this.host = host;
            this.small = small;
        }
    }

    @Override
    protected void onServiceConnected() {
        bridge = WailsBridge.get(this);
        enabled = true;
        NetworkService.resume(this);
        look();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (bridge != null) look();
    }

    @Override
    public void onInterrupt() {}

    @Override
    public void onDestroy() {
        enabled = false;
        bridge = null;
        main.removeCallbacksAndMessages(null);
        asking.shutdownNow();
        super.onDestroy();
    }

    private void look() {
        main.removeCallbacks(tick);
        if (!getSystemService(PowerManager.class).isInteractive() || getSystemService(KeyguardManager.class).isKeyguardLocked()) {
            main.postDelayed(tick, ASLEEP_MS);
            return;
        }
        main.postDelayed(tick, EVERY_MS);
        if (waiting) return;
        waiting = true;
        List<Shown> shown = shown();
        Uri.Builder question = new Uri.Builder().path("/restrictors/look");
        for (Shown s : shown) question.appendQueryParameter("at", s.app + " " + s.host);
        String path = question.build().toString();
        WailsBridge source = bridge;
        asking.execute(() -> {
            byte[] answer = source.serve(path, "GET");
            main.post(() -> {
                waiting = false;
                if (bridge != null && answer != null) close(shown, new String(answer, StandardCharsets.UTF_8));
            });
        });
    }

    private List<Shown> shown() {
        List<Shown> all = new ArrayList<>();
        for (AccessibilityWindowInfo window : getWindows()) {
            if (window.getType() != AccessibilityWindowInfo.TYPE_APPLICATION) continue;
            add(all, window.getRoot(), window.isInPictureInPictureMode());
        }
        // Some phones don't list their windows.
        if (all.isEmpty()) add(all, getRootInActiveWindow(), false);
        return all;
    }

    private void add(List<Shown> all, AccessibilityNodeInfo root, boolean small) {
        if (root == null || root.getPackageName() == null) return;
        String app = root.getPackageName().toString();
        if (app.equals(getPackageName())) return;
        String host = "";
        if (BROWSERS.contains(app)) {
            String now = address(root, app);
            if (now != null) hosts.put(app, now);
            host = hosts.getOrDefault(app, "");
        }
        all.add(new Shown(app, host, small));
    }

    private void close(List<Shown> shown, String answer) {
        try {
            JSONArray closed = new JSONArray(answer);
            for (int i = 0; i < closed.length(); i++) {
                Shown gone = shown.get(closed.getInt(i));
                if (gone.small) dismiss(gone.app);
                // It may have been left while Go was thinking.
                else if (shown().stream().anyMatch(s -> !s.small && s.app.equals(gone.app) && s.host.equals(gone.host))) performGlobalAction(GLOBAL_ACTION_HOME);
            }
        } catch (JSONException ignored) {
            // Go isn't ready yet, and the next look asks again.
        }
    }

    /** Going home leaves a small window where it is. */
    private void dismiss(String app) {
        for (AccessibilityWindowInfo window : getWindows()) {
            AccessibilityNodeInfo root = window.isInPictureInPictureMode() ? window.getRoot() : null;
            if (root != null && app.contentEquals(root.getPackageName())) root.performAction(AccessibilityNodeInfo.ACTION_DISMISS);
        }
    }

    /**
     * The host in the address bar, nothing if there is none in it, or null if the bar is out of sight or somebody is
     * typing. It never looks at the page itself.
     */
    private static String address(AccessibilityNodeInfo root, String app) {
        for (String bar : BARS) {
            for (AccessibilityNodeInfo node : root.findAccessibilityNodeInfosByViewId(app + ":id/" + bar)) {
                if (!node.isVisibleToUser() || node.isFocused() && node.isEditable()) continue;
                String text = node.getText() == null || node.isShowingHintText() ? "" : node.getText().toString().trim();
                if (text.isEmpty() || text.contains(" ")) return "";
                String host = Uri.parse(text.contains("://") ? text : "https://" + text).getHost();
                return host == null || !host.contains(".") ? "" : host.toLowerCase(Locale.ROOT);
            }
        }
        return null;
    }
}
