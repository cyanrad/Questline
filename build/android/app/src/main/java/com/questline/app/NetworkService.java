package com.questline.app;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.Uri;
import android.net.VpnService;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.os.PowerManager;
import android.provider.Settings;
import android.system.OsConstants;
import android.util.Log;

import com.wails.app.WailsBridge;

import org.json.JSONArray;
import org.json.JSONException;

import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Keeps closed what has no time left. What that is, and how much time there is, is up to restrictors/ alone.
 *
 * <p>For sites it is a VPN that stays on this phone. Only questions for addresses go through it, and the traffic of the
 * sites that are restricted. Everything else takes the way it always took. For apps it tells Go which are in front, and
 * sends away those that have to go.
 */
public final class NetworkService extends VpnService {
    static volatile boolean enabled;
    private static final String TAG = "Questline";
    private static final String CHANNEL = "restrictors";
    /** Two addresses that nobody has: this phone in the tunnel, and whoever it asks. */
    private static final String HERE = "10.139.48.1";
    private static final String THERE = "10.139.48.2";
    /** The addresses that stand for restricted sites, see restrictors/device/relay.go. */
    private static final String SITES = "198.18.0.0";
    private static final int MTU = 1500;
    private static final long EVERY_MS = 500;

    /** Everything happens here, one after the other. */
    private final ScheduledExecutorService work = Executors.newSingleThreadScheduledExecutor();
    private ConnectivityManager networks;
    private WailsBridge bridge;
    private Screen screen;

    /** Questions are passed on to whoever answers them in the network that the phone is in. */
    private final ConnectivityManager.NetworkCallback moves = new ConnectivityManager.NetworkCallback() {
        @Override
        public void onLinkPropertiesChanged(Network network, LinkProperties link) {
            tell(question(link));
        }
    };

    /** Starts it if the user wanted it before, and Android still lets it. */
    static void resume(Context context) {
        if (enabled || !context.getSharedPreferences(CHANNEL, MODE_PRIVATE).getBoolean("network", false) || prepare(context) != null) return;
        try {
            context.startForegroundService(new Intent(context, NetworkService.class));
        } catch (IllegalStateException e) {
            Log.w(TAG, "the restrictors have to wait until the app is opened", e);
        }
    }

    /** Remembers that the user wants it, and starts it. Android has to have asked them before. */
    static void begin(Context context) {
        context.getSharedPreferences(CHANNEL, MODE_PRIVATE).edit().putBoolean("network", true).apply();
        resume(context);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        bridge = WailsBridge.get(this);
        networks = getSystemService(ConnectivityManager.class);
        screen = new Screen(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        stay();
        if (enabled) return START_STICKY;
        enabled = true;
        // Android starts it by itself if the user made it the VPN that is always on.
        getSharedPreferences(CHANNEL, MODE_PRIVATE).edit().putBoolean("network", true).apply();
        networks.registerDefaultNetworkCallback(moves);
        work.execute(this::connect);
        work.scheduleWithFixedDelay(this::look, EVERY_MS, EVERY_MS, TimeUnit.MILLISECONDS);
        return START_STICKY;
    }

    /** Tells Android that the user knows about it, so that it isn't ended to save memory. */
    private void stay() {
        NotificationChannel channel = new NotificationChannel(CHANNEL, getString(R.string.restrictors), NotificationManager.IMPORTANCE_MIN);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
        Notification note = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.shield)
                .setContentTitle(getString(R.string.restrictors_on))
                .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
                .setOngoing(true)
                .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(1, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED);
        } else {
            startForeground(1, note);
        }
    }

    private void connect() {
        try {
            // This app is left out, so its own way to the server and to the sites never depends on it.
            Builder tunnel = new Builder()
                    .setSession(getString(R.string.restrictors))
                    .setMtu(MTU)
                    .addAddress(HERE, 32)
                    .addRoute(THERE, 32)
                    .addRoute(SITES, 16)
                    .addDnsServer(THERE)
                    .allowFamily(OsConstants.AF_INET6)
                    .setMetered(false) // As metered as the network below it, and no more.
                    .addDisallowedApplication(getPackageName());
            JSONArray apart = ask(new Uri.Builder().path("/restrictors/apart"));
            for (int i = 0; i < apart.length(); i++) {
                try {
                    tunnel.addDisallowedApplication(apart.getString(i));
                } catch (PackageManager.NameNotFoundException ignored) {
                    // It isn't on this phone.
                }
            }
            ParcelFileDescriptor made = tunnel.establish();
            if (made == null) throw new IllegalStateException("Android took the permission back");
            LinkProperties link = networks.getLinkProperties(networks.getActiveNetwork());
            // From here on the tunnel belongs to Go, which closes it.
            bridge.serve(question(link).appendQueryParameter("fd", String.valueOf(made.detachFd())).build().toString(), "GET");
        } catch (Exception e) {
            Log.e(TAG, "there is no tunnel", e);
            stopSelf();
        }
    }

    /** Tells Go what somebody has in front of them, and sends away what it says. */
    private void look() {
        try {
            if (!getSystemService(PowerManager.class).isInteractive() || getSystemService(KeyguardManager.class).isKeyguardLocked()) return;
            Set<String> front = new HashSet<>();
            Set<String> small = new HashSet<>();
            if (Screen.allowed(this)) {
                screen.read();
                front = screen.front();
                small = screen.small();
            }
            Uri.Builder question = new Uri.Builder().path("/restrictors/look");
            for (String app : front) question.appendQueryParameter("at", app);
            for (String app : small) if (!front.contains(app)) question.appendQueryParameter("at", app);
            JSONArray closed = ask(question);
            for (int i = 0; i < closed.length(); i++) {
                hush();
                // A small window stays where it is, but without sound and picture.
                if (front.contains(closed.getString(i))) home();
            }
        } catch (Exception e) {
            Log.e(TAG, "the screen can't be read", e); // An exception would end the timer.
        }
    }

    private void home() {
        if (!Settings.canDrawOverlays(this)) return; // Android only lets apps do this that may show something above others.
        startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }

    /** Whoever plays something stops when another app wants to, also in the background or in a small window. */
    private void hush() {
        AudioManager audio = getSystemService(AudioManager.class);
        AudioFocusRequest turn = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MOVIE).build())
                .build();
        audio.requestAudioFocus(turn);
        audio.abandonAudioFocusRequest(turn);
    }

    /** The user turned it off in the settings, or another VPN took over. */
    @Override
    public void onRevoke() {
        getSharedPreferences(CHANNEL, MODE_PRIVATE).edit().putBoolean("network", false).apply();
        super.onRevoke();
    }

    @Override
    public void onDestroy() {
        if (enabled) {
            enabled = false;
            networks.unregisterNetworkCallback(moves);
            tell(new Uri.Builder().path("/restrictors/close"));
        }
        work.shutdown();
        super.onDestroy();
    }

    private static Uri.Builder question(LinkProperties link) {
        Uri.Builder question = new Uri.Builder().path("/restrictors/open");
        if (link != null) {
            for (InetAddress server : link.getDnsServers()) {
                String address = server.getHostAddress();
                if (address != null && !address.equals(THERE)) question.appendQueryParameter("dns", address);
            }
        }
        return question;
    }

    private JSONArray ask(Uri.Builder question) throws JSONException {
        byte[] answer = bridge.serve(question.build().toString(), "GET");
        return answer == null || answer.length == 0 ? new JSONArray() : new JSONArray(new String(answer, StandardCharsets.UTF_8));
    }

    private void tell(Uri.Builder news) {
        String path = news.build().toString();
        try {
            work.execute(() -> bridge.serve(path, "GET"));
        } catch (RejectedExecutionException ignored) {
            // It is ending.
        }
    }
}
