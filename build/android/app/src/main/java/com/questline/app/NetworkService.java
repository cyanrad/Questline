package com.questline.app;

import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.Uri;
import android.net.VpnService;
import android.os.ParcelFileDescriptor;
import android.system.OsConstants;
import android.util.Log;

import com.wails.app.WailsBridge;

import java.net.InetAddress;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Has the phone ask Go where sites are, so that those without time left have no address in any app. To Android this
 * is a VPN, but only these questions go through it, and none of them leaves for anywhere new. Everything else takes
 * the way it always took.
 */
public final class NetworkService extends VpnService {
    static volatile boolean enabled;
    private static final String TAG = "Questline";
    /** Two addresses that nobody has: this phone in the tunnel, and whoever it asks. */
    private static final String HERE = "10.139.48.1";
    private static final String THERE = "10.139.48.2";
    private static final int MTU = 1500;

    private final ExecutorService telling = Executors.newSingleThreadExecutor();
    private ConnectivityManager networks;
    private WailsBridge bridge;

    /** The questions are passed on to whoever answers them in the network that the phone is in. */
    private final ConnectivityManager.NetworkCallback moves = new ConnectivityManager.NetworkCallback() {
        @Override
        public void onLinkPropertiesChanged(Network network, LinkProperties link) {
            tell(question(link));
        }
    };

    /** Starts it if the user agreed to it before. */
    static void resume(Context context) {
        if (enabled || !wanted(context) || prepare(context) != null) return;
        try {
            context.startService(new Intent(context, NetworkService.class));
        } catch (IllegalStateException e) {
            Log.w(TAG, "the network has to wait until the app is opened", e);
        }
    }

    private static boolean wanted(Context context) {
        return context.getSharedPreferences("restrictors", MODE_PRIVATE).getBoolean("network", false);
    }

    /** Remembers that the user wants it, and starts it. Android has to have asked them before. */
    static void begin(Context context) {
        context.getSharedPreferences("restrictors", MODE_PRIVATE).edit().putBoolean("network", true).apply();
        resume(context);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        bridge = WailsBridge.get(this);
        networks = getSystemService(ConnectivityManager.class);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        if (enabled) return START_STICKY;
        try {
            // This app is left out, so its own way to the server and to other resolvers never depends on it.
            ParcelFileDescriptor tunnel = new Builder()
                    .setSession(getString(R.string.restrictors))
                    .setMtu(MTU)
                    .addAddress(HERE, 32)
                    .addRoute(THERE, 32)
                    .addDnsServer(THERE)
                    .allowFamily(OsConstants.AF_INET6)
                    .setMetered(false) // As metered as the network below it, and no more.
                    .addDisallowedApplication(getPackageName())
                    .establish();
            if (tunnel == null) {
                stopSelf();
                return START_NOT_STICKY;
            }
            enabled = true;
            LinkProperties link = networks.getLinkProperties(networks.getActiveNetwork());
            // From here on the tunnel belongs to Go, which closes it.
            tell(question(link).appendQueryParameter("fd", String.valueOf(tunnel.detachFd())));
            networks.registerDefaultNetworkCallback(moves);
        } catch (Exception e) {
            Log.e(TAG, "there is no tunnel", e);
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_STICKY;
    }

    /** The user turned it off in the settings, or another VPN took over. */
    @Override
    public void onRevoke() {
        getSharedPreferences("restrictors", MODE_PRIVATE).edit().putBoolean("network", false).apply();
        super.onRevoke();
    }

    @Override
    public void onDestroy() {
        if (enabled) {
            enabled = false;
            networks.unregisterNetworkCallback(moves);
            tell(new Uri.Builder().path("/restrictors/close"));
        }
        telling.shutdown();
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

    private void tell(Uri.Builder question) {
        String path = question.build().toString();
        telling.execute(() -> bridge.serve(path, "GET"));
    }
}
