package com.questline.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Installs the newer version of this app that Go has downloaded (see client/update.go). Android ends the app to do
 * so, and only takes one that is signed with the same key. Once the user has allowed the app to install anything at
 * all, Android 12 and later do it without asking again.
 */
public final class Installer extends BroadcastReceiver {
    private static final String TAG = "Questline";
    private static final String ASKED = "asked";
    private static final AtomicBoolean busy = new AtomicBoolean();

    /** Whether the user is in the settings of the phone, to allow this app to install its updates. */
    private static boolean allowing;

    /** For a user who asked for it, and may be asked something in return. */
    static void ask(Activity activity) {
        if (newer(activity) == null) return;
        if (activity.getPackageManager().canRequestPackageInstalls()) {
            start(activity, true);
            return;
        }
        allowing = true;
        activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.getPackageName())));
    }

    /** Goes on where ask() left off, if the user allowed it. */
    static void resumed(Activity activity) {
        if (!allowing) return;
        allowing = false;
        if (activity.getPackageManager().canRequestPackageInstalls()) start(activity, true);
    }

    /** For when nobody looks. Does nothing if the user would have to be asked. */
    static void quietly(Context context) {
        if (allowing || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        if (context.getPackageManager().canRequestPackageInstalls() && newer(context) != null) start(context, false);
    }

    /** What was downloaded, or null. The last update is still there until Go has looked for the next one. */
    private static File newer(Context context) {
        File[] files = new File(context.getFilesDir(), "update").listFiles((folder, name) -> name.endsWith(".apk"));
        if (files == null) return null;
        for (File file : files) {
            PackageInfo found = context.getPackageManager().getPackageArchiveInfo(file.getPath(), 0);
            if (found != null && context.getPackageName().equals(found.packageName) && found.getLongVersionCode() > BuildConfig.VERSION_CODE) return file;
        }
        return null;
    }

    private static void start(Context activity, boolean asked) {
        if (!busy.compareAndSet(false, true)) return;
        Context context = activity.getApplicationContext();
        new Thread(() -> {
            try {
                File file = newer(context);
                if (file == null) busy.set(false);
                else hand(context, file, asked);
            } catch (IOException | RuntimeException e) {
                busy.set(false);
                Log.e(TAG, "the update can't be installed", e);
            }
        }).start();
    }

    /** Hands the file to Android, which answers to onReceive. */
    private static void hand(Context context, File file, boolean asked) throws IOException {
        PackageInstaller installer = context.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams wanted = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        wanted.setAppPackageName(context.getPackageName());
        wanted.setSize(file.length());
        wanted.setInstallReason(PackageManager.INSTALL_REASON_USER);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) wanted.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = installer.createSession(wanted);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (InputStream from = Files.newInputStream(file.toPath()); OutputStream to = session.openWrite("app", 0, file.length())) {
                byte[] piece = new byte[1 << 16];
                for (int n; (n = from.read(piece)) > 0; ) to.write(piece, 0, n);
                session.fsync(to);
            }
            // Android fills in how it went, so this can't be an unchangeable one.
            int changeable = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0;
            Intent answer = new Intent(context, Installer.class).putExtra(ASKED, asked);
            session.commit(PendingIntent.getBroadcast(context, id, answer, PendingIntent.FLAG_UPDATE_CURRENT | changeable).getIntentSender());
        } catch (IOException | RuntimeException e) {
            installer.abandonSession(id);
            throw e;
        }
    }

    @Override
    public void onReceive(Context context, Intent answer) {
        int status = answer.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        busy.set(false);
        if (status == PackageInstaller.STATUS_SUCCESS) return;
        if (status != PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Log.w(TAG, "the update wasn't installed: " + answer.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            return;
        }
        Intent question = question(answer);
        if (answer.getBooleanExtra(ASKED, false) && question != null) {
            context.startActivity(question.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return;
        }
        try {
            context.getPackageManager().getPackageInstaller().abandonSession(answer.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, 0));
        } catch (SecurityException e) {
            Log.w(TAG, "the question is gone already", e);
        }
    }

    @SuppressWarnings("deprecation") // Older phones have no other way.
    private static Intent question(Intent answer) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) return answer.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class);
        return answer.getParcelableExtra(Intent.EXTRA_INTENT);
    }
}
