package com.questline.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Starts the restrictors again after the phone was off or the app was updated. */
public final class Starter extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String why = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(why) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(why)) NetworkService.resume(context);
    }
}
