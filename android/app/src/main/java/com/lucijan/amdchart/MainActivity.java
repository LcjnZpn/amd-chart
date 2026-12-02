package com.lucijan.amdchart;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Zeigt die Chart-Seite aus den App-Dateien in einem Vollbild-WebView. */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private boolean watching = false, asked = false;
    private int noteId = 100;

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

    private void askPermission() {
        if (asked || Build.VERSION.SDK_INT < 33) return;
        asked = true;
        if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
    }

    @SuppressWarnings("deprecation")
    private void showAlarm(String title, String text) {
        channels(this);
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = builder(this, CH_ALARM)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setContentIntent(pi);
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        getSystemService(NotificationManager.class).notify(noteId++, b.build());
    }

    private void setWatch(boolean on) {
        if (on == watching) return;
        watching = on;
        Intent i = new Intent(this, WatchService.class);
        try {
            if (on) {
                askPermission();
                if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i);
            } else stopService(i);
        } catch (Exception e) { watching = false; }
    }

    /** Schnittstelle für die Chart-Seite (window.AMDApp) */
    public class Bridge {
        @JavascriptInterface public void notify(final String title, final String text) {
            runOnUiThread(() -> { askPermission(); showAlarm(title, text); });
        }
        @JavascriptInterface public void watch(final boolean on) { runOnUiThread(() -> setWatch(on)); }
        @JavascriptInterface public void perm() { runOnUiThread(() -> askPermission()); }
        @JavascriptInterface public void battery() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
                } catch (Exception e) {
                    try { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) { }
                }
            });
        }
    }

    /** Börsen, deren Kursdaten die App selbst abholt. Viele Börsen sperren den Abruf aus Webseiten (CORS),
     *  die App ist aber keine Webseite – so funktionieren alle Börsen. */
    private static final Set<String> PROXY_HOSTS = new HashSet<>(Arrays.asList(
            "api.bybit.com", "www.okx.com", "api.exchange.coinbase.com", "api.gateio.ws",
            "api.mexc.com", "contract.mexc.com", "api.kucoin.com", "api-futures.kucoin.com",
            "api.kraken.com", "api.huobi.pro", "api.bitget.com", "fapi.bitunix.com"));

    private static WebResourceResponse proxy(WebResourceRequest req) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(req.getUrl().toString()).openConnection();
            c.setConnectTimeout(10000);
            c.setReadTimeout(20000);
            c.setRequestProperty("Accept", "application/json");
            c.setRequestProperty("User-Agent", "AMD-Chart-App/1.0 (Android)");
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (in != null) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                in.close();
            }
            Map<String, String> h = new HashMap<>();
            h.put("Access-Control-Allow-Origin", "*");
            h.put("Cache-Control", "no-store");
            String reason = c.getResponseMessage();
            if (reason == null || reason.trim().isEmpty()) reason = "OK";
            if (code < 100 || code > 599 || (code >= 300 && code < 400)) { code = 502; reason = "Bad Gateway"; }
            String type = c.getContentType();
            String mime = type == null ? "application/json" : type.split(";")[0].trim();
            return new WebResourceResponse(mime, "utf-8", code, reason, h, new ByteArrayInputStream(out.toByteArray()));
        } catch (Exception e) {
            return null; // WebView versucht es dann selbst
        } finally {
            if (c != null) c.disconnect();
        }
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#07130d"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // Favoriten, Einstellungen, Profile
        s.setDatabaseEnabled(true);
        s.setTextZoom(100);                    // Systemschriftgröße soll das Layout nicht sprengen
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        // Seite über eine https-Adresse ausliefern, damit Speicher und Börsen-Abrufe wie im Browser funktionieren
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("GET".equalsIgnoreCase(request.getMethod()) && "https".equals(u.getScheme())
                        && PROXY_HOSTS.contains(u.getHost())) {
                    WebResourceResponse r = proxy(request);
                    if (r != null) return r;
                }
                return loader.shouldInterceptRequest(u);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (HOST.equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true; // fremde Links im normalen Browser öffnen
            }
        });

        web.addJavascriptInterface(new Bridge(), "AMDApp");

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); // Bildschirm bleibt beim Chart an

        if (state != null) web.restoreState(state);
        else web.loadUrl("https://" + HOST + "/assets/index.html");
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { super.onPause(); if (!watching) web.onPause(); }
    @Override protected void onDestroy() { setWatch(false); super.onDestroy(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
