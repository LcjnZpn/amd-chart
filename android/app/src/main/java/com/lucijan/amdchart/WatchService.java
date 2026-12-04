package com.lucijan.amdchart;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

/**
 * Läuft, solange Papiertrading/Alarm im Hintergrund weiterlaufen sollen – auch wenn die App
 * weggewischt wurde. Nach Neustart des Handys oder einem Update startet BootReceiver ihn wieder.
 * Ist die Seite nicht geladen (z. B. nach dem Neustart), lädt der Dienst sie ohne Bildschirm.
 */
public class WatchService extends Service {
    private static final long TICK_MS = 20000;
    private PowerManager.WakeLock lock;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            // Android bremst Zeitgeber in unsichtbaren Seiten – deshalb stößt der Dienst die Prüfung selbst an
            try {
                if (WebHost.web != null) WebHost.web.evaluateJavascript("window.bgTick&&window.bgTick()", null);
            } catch (Exception ignored) { }
            h.postDelayed(this, TICK_MS);
        }
    };

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!WebHost.prefs(this).getBoolean("watch", false)) { stopSelf(); return START_NOT_STICKY; }
        MainActivity.channels(this);
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = MainActivity.builder(this, MainActivity.CH_WATCH)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("AMD Chart beobachtet den Markt")
                .setContentText("Favoriten-Scan, Papiertrading und Alarm laufen weiter. Ausschalten in der App.")
                .setOngoing(true)
                .setContentIntent(pi)
                .build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            else startForeground(7, n);
        } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        WebHost.watching = true;
        if (lock == null) {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "amdchart:watch");
            lock.setReferenceCounted(false);
            lock.acquire();
        }
        if (WebHost.web == null) WebHost.get(this);   // Seite ohne Bildschirm laden
        WebHost.web.onResume();
        WebHost.web.resumeTimers();
        h.removeCallbacks(tick);
        h.postDelayed(tick, TICK_MS);
        return START_STICKY;                            // wird der Dienst beendet, startet Android ihn neu
    }

    @Override
    public void onDestroy() {
        h.removeCallbacks(tick);
        WebHost.watching = false;
        if (WebHost.activity == null) WebHost.destroy();
        if (lock != null && lock.isHeld()) lock.release();
        lock = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
