package com.questline.app;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.media.AudioManager;
import android.os.Process;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Knows which apps are in front, from the list that Android keeps for its own statistics. It has names and times, and
 * nothing of what an app shows. The user allows it in the settings. Use it on one thread.
 */
final class Screen {
    /** How far back to look at first, because an app may have been open for a while. */
    private static final long BACK_MS = 6 * 60 * 60 * 1000;
    /** Android writes things down a little late, so the last moments are read twice. */
    private static final long AGAIN_MS = 3000;
    /** Between two apps, the one before pauses for a moment. One that is still there after this is in a small window. */
    private static final long BETWEEN_MS = 2000;

    private final UsageStatsManager usage;
    private final AudioManager audio;
    private final String self;
    /** What is on the screen: 0 for what is in front, and since when for what is paused. */
    private final Map<String, Long> shown = new HashMap<>();
    private long until;

    Screen(Context context) {
        usage = context.getSystemService(UsageStatsManager.class);
        audio = context.getSystemService(AudioManager.class);
        self = context.getPackageName();
    }

    static boolean allowed(Context context) {
        AppOpsManager ops = context.getSystemService(AppOpsManager.class);
        return ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.getPackageName()) == AppOpsManager.MODE_ALLOWED;
    }

    /** Brings it up to date. */
    void read() {
        long now = System.currentTimeMillis();
        if (until == 0 || until > now) {
            shown.clear();
            until = now - BACK_MS;
        }
        UsageEvents events = usage.queryEvents(until - AGAIN_MS, now);
        until = now;
        UsageEvents.Event event = new UsageEvents.Event();
        while (events != null && events.getNextEvent(event)) {
            String activity = event.getPackageName() + " " + event.getClassName();
            switch (event.getEventType()) {
                case UsageEvents.Event.ACTIVITY_RESUMED:
                    shown.put(activity, 0L);
                    break;
                case UsageEvents.Event.ACTIVITY_PAUSED:
                    shown.put(activity, event.getTimeStamp());
                    break;
                case UsageEvents.Event.ACTIVITY_STOPPED:
                    shown.remove(activity);
                    break;
                case UsageEvents.Event.DEVICE_SHUTDOWN:
                case UsageEvents.Event.DEVICE_STARTUP:
                    shown.clear();
                    break;
                default:
                    break;
            }
        }
    }

    /** The apps that fill the screen, or a part of it. */
    Set<String> front() {
        Set<String> apps = new HashSet<>();
        shown.forEach((activity, since) -> {
            if (since == 0) add(apps, activity);
        });
        return apps;
    }

    /** The apps that play something in a small window above the others. */
    Set<String> small() {
        Set<String> apps = new HashSet<>();
        if (!audio.isMusicActive()) return apps;
        long now = System.currentTimeMillis();
        shown.forEach((activity, since) -> {
            if (since != 0 && now - since > BETWEEN_MS) add(apps, activity);
        });
        return apps;
    }

    private void add(Set<String> apps, String activity) {
        String app = activity.substring(0, activity.indexOf(' '));
        if (!app.equals(self)) apps.add(app);
    }
}
