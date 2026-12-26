package com.questline.app;

import android.accessibilityservice.AccessibilityService;
import android.app.KeyguardManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import com.wails.app.WailsBridge;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** User-enabled in Android Accessibility. Matching happens entirely on this device. */
public final class RestrictorService extends AccessibilityService {
    static volatile boolean enabled;
    private static final Set<String> BROWSERS = Set.of("com.android.chrome", "com.chrome.beta",
            "com.brave.browser", "com.microsoft.emmx", "com.sec.android.app.sbrowser", "org.mozilla.firefox");
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private WailsBridge bridge;
    private boolean fetching;
    private JSONObject policy;
    private long received;
    private long next;

    @Override protected void onServiceConnected() {
        bridge = WailsBridge.get(this);
        enabled = true;
        check();
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent event) {
        if (bridge != null) check();
    }

    @Override public void onInterrupt() {}

    @Override public void onDestroy() {
        enabled = false;
        bridge = null;
        main.removeCallbacksAndMessages(null);
        network.shutdownNow();
        super.onDestroy();
    }

    private final Runnable tick = this::check;

    private void check() {
        main.removeCallbacks(tick);
        if (!getSystemService(PowerManager.class).isInteractive()
                || getSystemService(KeyguardManager.class).isKeyguardLocked()) {
            main.postDelayed(tick, 3000);
            return;
        }
        long now = android.os.SystemClock.elapsedRealtime();
        long active = match(now);
        if (!fetching && now >= next) {
            fetching = true;
            next = now + (active == 0 ? 2500 : 950);
            WailsBridge source = bridge;
            network.execute(() -> {
                byte[] response = source.serve("/restrictors/" + active, "GET");
                main.post(() -> {
                    if (bridge == null) return;
                    fetching = false;
                    if (response != null) {
                        try {
                            policy = new JSONObject(new String(response, StandardCharsets.UTF_8));
                            received = android.os.SystemClock.elapsedRealtime();
                        } catch (JSONException ignored) { /* Keep the last valid rules. */ }
                    }
                    check();
                });
            });
        }
        main.postDelayed(tick, 500);
    }

    private long match(long now) {
        if (policy == null) return 0;
        JSONArray rules = policy.optJSONArray("rules");
        long elapsed = now - received;
        if (rules == null || rules.length() == 0 ||
                policy.optLong("emergencyUntil") > policy.optLong("now") + elapsed) return 0;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null || root.getPackageName() == null) return 0;
        String app = root.getPackageName().toString().toLowerCase(Locale.ROOT);
        if (app.equals(getPackageName()) || app.startsWith("com.android.") && !BROWSERS.contains(app)) return 0;
        String host = BROWSERS.contains(app) ? address(root, app) : "";
        for (int i = 0; i < rules.length(); i++) {
            JSONObject rule = rules.optJSONObject(i);
            if (rule == null || !(matches(rule.optJSONArray("android"), app, false)
                    || matches(rule.optJSONArray("sites"), host, true))) continue;
            if (elapsed < 5000 && rule.optLong("leftMs") > elapsed) {
                next = Math.min(next, received + 950);
                return rule.optLong("id");
            }
            performGlobalAction(GLOBAL_ACTION_HOME);
            return 0;
        }
        return 0;
    }

    private static boolean matches(JSONArray list, String value, boolean domain) {
        if (list == null || value.isEmpty()) return false;
        for (int i = 0; i < list.length(); i++) {
            String target = list.optString(i);
            if (value.equals(target) || domain && value.endsWith("." + target)) return true;
        }
        return false;
    }

    /** Only inspect a displayed address bar, never an editable query or the page body. */
    private static String address(AccessibilityNodeInfo root, String app) {
        for (String id : new String[]{"url_bar", "mozac_browser_toolbar_url_view", "location_bar_edit_text"}) {
            for (AccessibilityNodeInfo node : root.findAccessibilityNodeInfosByViewId(app + ":id/" + id)) {
                if (node.getText() == null || node.isFocused() && node.isEditable()) continue;
                String value = node.getText().toString().trim();
                String host = Uri.parse(value.contains("://") ? value : "https://" + value).getHost();
                if (host != null) return host.toLowerCase(Locale.ROOT).replaceFirst("\\.$", "");
            }
        }
        return "";
    }
}
