package com.lucijan.amdchart;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;

/** Zeigt die Chart-Seite im Vollbild. Die Seite selbst gehört WebHost und läuft im Hintergrund weiter. */
public class MainActivity extends Activity {
    private WebView web;

    static final String CH_ALARM = "alarm", CH_WATCH = "watch";

    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel a = new NotificationChannel(CH_ALARM, "Setup-Alarm", NotificationManager.IMPORTANCE_HIGH);
        a.setDescription("Neue Setups und geschlossene Papier-Trades");
        a.enableVibration(true);
        nm.createNotificationChannel(a);
        NotificationChannel w = new NotificationChannel(CH_WATCH, "Hintergrund", NotificationManager.IMPORTANCE_LOW);
        w.setDescription("Zeigt an, dass die App im Hintergrund weiterläuft");
        nm.createNotificationChannel(w);
    }

    @SuppressWarnings("deprecation")
    static Notification.Builder builder(Context c, String ch) {
        return Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, ch) : new Notification.Builder(c);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = WebHost.attach(this);
        setContentView(web);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); // Bildschirm bleibt beim Chart an
        // war der Hintergrund vor einem Update/Neustart an, gleich wieder einschalten
        if (WebHost.prefs(this).getBoolean("watch", false)) WebHost.setWatch(this, true);
    }

    @Override protected void onResume() { super.onResume(); WebHost.activity = this; web.onResume(); web.resumeTimers(); }
    @Override protected void onPause() { super.onPause(); if (!WebHost.watching) web.onPause(); }
    @Override protected void onDestroy() { WebHost.detach(this); super.onDestroy(); }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
