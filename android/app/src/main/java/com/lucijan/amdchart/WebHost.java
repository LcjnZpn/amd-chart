package com.lucijan.amdchart;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.MutableContextWrapper;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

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

/**
 * Hält die Chart-Seite in EINEM WebView für die ganze App.
 * Das WebView gehört nicht der Activity: Wird die App weggewischt, läuft die Seite im
 * Hintergrunddienst weiter (Favoriten-Scan, Papiertrading, Alarm). Öffnest du die App wieder,
 * wird dasselbe WebView angezeigt – nichts wird neu geladen.
 */
final class WebHost {
    static final String HOST = "appassets.androidplatform.net";
    static final String URL0 = "https://" + HOST + "/assets/index.html";
    private static final Handler UI = new Handler(Looper.getMainLooper());

    static WebView web;
    static Activity activity;           // gerade sichtbare Activity, sonst null
    static boolean watching = false;
    private static boolean asked = false;
    private static int noteId = 100;

    private WebHost() { }

    static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences("amdchart", Context.MODE_PRIVATE);
    }

    /** Liefert das WebView; legt es beim ersten Mal an und lädt die Seite. */
    @SuppressLint("SetJavaScriptEnabled")
    static WebView get(Context ctx) {
        if (web != null) return web;
        Context app = ctx.getApplicationContext();
        web = new WebView(new MutableContextWrapper(ctx instanceof Activity ? ctx : app));
        web.setBackgroundColor(Color.parseColor("#07130d"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // Favoriten, Einstellungen, Spielgeld-Konto
        s.setDatabaseEnabled(true);
        s.setTextZoom(100);                    // Systemschriftgröße soll das Layout nicht sprengen
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        // Seite über eine https-Adresse ausliefern, damit Speicher und Börsen-Abrufe wie im Browser funktionieren
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(app))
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
                try {
                    view.getContext().startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                } catch (Exception ignored) { }
                return true; // fremde Links im normalen Browser öffnen
            }
        });
        web.addJavascriptInterface(new Bridge(app), "AMDApp");
        if (!(ctx instanceof Activity)) {
            // ohne Bildschirm: der Seite trotzdem eine Größe geben, damit der Chart rechnen kann
            web.measure(View.MeasureSpec.makeMeasureSpec(1080, View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(1920, View.MeasureSpec.EXACTLY));
            web.layout(0, 0, 1080, 1920);
        }
        web.loadUrl(URL0);
        return web;
    }

    /** Activity zeigt das WebView an. */
    static WebView attach(Activity a) {
        activity = a;
        WebView w = get(a);
        ((MutableContextWrapper) w.getContext()).setBaseContext(a);
        ViewGroup p = (ViewGroup) w.getParent();
        if (p != null) p.removeView(w);
        return w;
    }

    /** Activity wird geschlossen. Läuft der Hintergrund, bleibt die Seite erhalten, sonst wird sie beendet. */
    static void detach(Activity a) {
        if (activity == a) activity = null;
        if (web == null) return;
        ViewGroup p = (ViewGroup) web.getParent();
        if (p != null) p.removeView(web);
        if (watching) {
            ((MutableContextWrapper) web.getContext()).setBaseContext(a.getApplicationContext());
            web.onResume();
            web.resumeTimers();
        } else destroy();
    }

    static void destroy() {
        if (web == null) return;
        try { web.destroy(); } catch (Exception ignored) { }
        web = null;
    }

    /** Hintergrund ein/aus. Der Zustand wird gespeichert, damit er nach Neustart oder Update wieder anläuft. */
    static void setWatch(Context c, boolean on) {
        prefs(c).edit().putBoolean("watch", on).apply();
        if (on == watching) return;
        watching = on;
        Intent i = new Intent(c.getApplicationContext(), WatchService.class);
        try {
            if (on) {
                askPermission();
                if (Build.VERSION.SDK_INT >= 26) c.getApplicationContext().startForegroundService(i);
                else c.getApplicationContext().startService(i);
            } else c.getApplicationContext().stopService(i);
        } catch (Exception e) { watching = false; }
    }

    static void askPermission() {
        Activity a = activity;
        if (a == null || asked || Build.VERSION.SDK_INT < 33) return;
        asked = true;
        if (a.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED)
            a.requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
    }

    @SuppressWarnings("deprecation")
    static void showAlarm(Context c, String title, String text) {
        MainActivity.channels(c);
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pi = PendingIntent.getActivity(c, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = MainActivity.builder(c, MainActivity.CH_ALARM)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setContentIntent(pi);
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        c.getSystemService(NotificationManager.class).notify(noteId++, b.build());
    }

    static void shareFile(Context app, String name, String text) {
        try {
            File dir = new File(app.getCacheDir(), "export");
            if (!dir.isDirectory() && !dir.mkdirs()) return;
            String safe = name == null ? "export.json" : name.replaceAll("[^A-Za-z0-9._-]", "_");
            File f = new File(dir, safe);
            try (FileOutputStream out = new FileOutputStream(f)) { out.write(text.getBytes(StandardCharsets.UTF_8)); }
            Uri uri = FileProvider.getUriForFile(app, app.getPackageName() + ".files", f);
            Intent send = new Intent(Intent.ACTION_SEND)
                    .setType("application/json")
                    .putExtra(Intent.EXTRA_STREAM, uri)
                    .putExtra(Intent.EXTRA_SUBJECT, safe)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(ClipData.newRawUri(safe, uri));
            Intent chooser = Intent.createChooser(send, "Trades exportieren");
            Context c = activity != null ? activity : app;
            if (activity == null) chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(chooser);
        } catch (Exception ignored) { }
    }

    /** Schnittstelle für die Chart-Seite (window.AMDApp) */
    static final class Bridge {
        private final Context app;
        Bridge(Context app) { this.app = app; }
        @JavascriptInterface public void notify(final String title, final String text) {
            UI.post(() -> { askPermission(); showAlarm(app, title, text); });
        }
        @JavascriptInterface public void watch(final boolean on) { UI.post(() -> setWatch(app, on)); }
        // ---- OKX (nur Demo) ----
        @JavascriptInterface public String okxStatus() { return OkxClient.status(app); }
        @JavascriptInterface public String okxSave(String k, String s, String p, String region) { return OkxClient.save(app, k, s, p, region); }
        @JavascriptInterface public void okxClear() { OkxClient.clear(app); }
        /** Antwort kommt asynchron über window.__okx(id, json) zurück */
        @JavascriptInterface public void okxReq(final int id, String method, String path, String body, boolean auth) {
            OkxClient.request(app, method, path, body, auth, json -> UI.post(() -> {
                if (web != null) web.evaluateJavascript("window.__okx&&window.__okx(" + id + "," + org.json.JSONObject.quote(json) + ")", null);
            }));
        }
        /** Datei (z. B. Trade-Export) über das Teilen-Menü von Android weitergeben */
        @JavascriptInterface public void share(final String name, final String text) { UI.post(() -> shareFile(app, name, text)); }
        @JavascriptInterface public void perm() { UI.post(WebHost::askPermission); }
        /** true, wenn gerade kein Bildschirm der App offen ist (Seite läuft nur im Hintergrund) */
        @JavascriptInterface public boolean background() { return activity == null; }
        @JavascriptInterface public void battery() {
            UI.post(() -> {
                Context c = activity != null ? activity : app;
                int f = activity != null ? 0 : Intent.FLAG_ACTIVITY_NEW_TASK;
                try {
                    c.startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + app.getPackageName())).addFlags(f));
                } catch (Exception e) {
                    try { c.startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(f)); } catch (Exception ignored) { }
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
}
