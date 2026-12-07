package com.lucijan.amdchart;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * OKX-Anbindung – in dieser Version NUR Demo-Handel.
 * - API-Schlüssel, Secret und Passphrase liegen verschlüsselt (Android-Schlüsselspeicher, AES-GCM) auf dem Handy.
 * - Das Secret verlässt diese Klasse nie; die Chart-Seite bekommt nur die Antworten von OKX.
 * - Jede Anfrage trägt fest „x-simulated-trading: 1“ – echte Orders sind mit diesem Build nicht möglich.
 */
final class OkxClient {
    private static final String ALIAS = "amd_okx_key", PREF = "okx";
    private static final ExecutorService POOL = Executors.newFixedThreadPool(3);
    private static long offsetMs = 0;           // Abweichung zur OKX-Serverzeit
    private static long offsetAt = 0;

    private OkxClient() { }

    private static SharedPreferences prefs(Context c) { return c.getApplicationContext().getSharedPreferences(PREF, Context.MODE_PRIVATE); }

    // ---------- Verschlüsselung ----------
    private static SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!ks.containsAlias(ALIAS)) {
            KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            kg.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build());
            kg.generateKey();
        }
        return (SecretKey) ks.getKey(ALIAS, null);
    }

    private static String enc(String plain) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = c.getIV(), ct = c.doFinal(plain.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(ct, Base64.NO_WRAP);
    }

    private static String dec(String s) throws Exception {
        if (s == null) return null;
        String[] p = s.split(":");
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(p[0], Base64.NO_WRAP)));
        return new String(c.doFinal(Base64.decode(p[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    // ---------- Schlüssel verwalten ----------
    static String save(Context c, String apiKey, String secret, String pass, String region) {
        try {
            if (apiKey == null || secret == null || pass == null || apiKey.trim().isEmpty() || secret.trim().isEmpty() || pass.isEmpty())
                return "{\"ok\":false,\"msg\":\"Bitte API-Schlüssel, Secret und Passphrase eingeben.\"}";
            prefs(c).edit()
                    .putString("k", enc(apiKey.trim()))
                    .putString("s", enc(secret.trim()))
                    .putString("p", enc(pass))
                    .putString("region", "global".equals(region) ? "global" : "eea")
                    .putString("tail", apiKey.trim().length() > 4 ? apiKey.trim().substring(apiKey.trim().length() - 4) : "")
                    .apply();
            return "{\"ok\":true}";
        } catch (Exception e) {
            return "{\"ok\":false,\"msg\":" + JSONObject.quote("Speichern fehlgeschlagen: " + e.getMessage()) + "}";
        }
    }

    static void clear(Context c) { prefs(c).edit().clear().apply(); }

    static String status(Context c) {
        SharedPreferences p = prefs(c);
        boolean set = p.contains("k") && p.contains("s") && p.contains("p");
        try {
            return new JSONObject().put("set", set).put("demo", true).put("region", p.getString("region", "eea"))
                    .put("tail", p.getString("tail", "")).toString();
        } catch (Exception e) { return "{\"set\":false}"; }
    }

    private static String host(Context c) { return "global".equals(prefs(c).getString("region", "eea")) ? "https://www.okx.com" : "https://eea.okx.com"; }

    // ---------- Anfragen ----------
    interface Done { void run(String json); }

    /** Führt eine Anfrage im Hintergrund aus. Nur /api/v5/… und GET/POST. */
    static void request(final Context c, final String method, final String path, final String body, final boolean auth, final Done done) {
        POOL.execute(() -> {
            String out;
            try { out = call(c, method, path, body, auth); }
            catch (Exception e) { out = errJson("Netzwerkfehler: " + e.getMessage()); }
            done.run(out);
        });
    }

    private static String errJson(String msg) { return "{\"code\":\"app\",\"msg\":" + JSONObject.quote(msg) + ",\"data\":[]}"; }

    private static String iso(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date(ms));
    }

    private static void syncTime(Context c) {
        if (System.currentTimeMillis() - offsetAt < 10 * 60_000) return;
        try {
            JSONObject j = new JSONObject(http(host(c) + "/api/v5/public/time", "GET", null, null));
            long server = Long.parseLong(j.getJSONArray("data").getJSONObject(0).getString("ts"));
            offsetMs = server - System.currentTimeMillis();
            offsetAt = System.currentTimeMillis();
        } catch (Exception ignored) { }
    }

    private static String call(Context c, String method, String path, String body, boolean auth) throws Exception {
        if (path == null || !path.startsWith("/api/v5/")) return errJson("Pfad nicht erlaubt");
        if (!"GET".equals(method) && !"POST".equals(method)) return errJson("Methode nicht erlaubt");
        String b = "POST".equals(method) ? (body == null || body.isEmpty() ? "{}" : body) : "";
        String[][] headers;
        if (auth) {
            SharedPreferences p = prefs(c);
            String k = dec(p.getString("k", null)), s = dec(p.getString("s", null)), pw = dec(p.getString("p", null));
            if (k == null || s == null || pw == null) return errJson("Noch kein OKX-Demo-Schlüssel gespeichert");
            syncTime(c);
            String ts = iso(System.currentTimeMillis() + offsetMs);
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(s.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String sign = Base64.encodeToString(mac.doFinal((ts + method + path + b).getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            headers = new String[][]{{"OK-ACCESS-KEY", k}, {"OK-ACCESS-SIGN", sign}, {"OK-ACCESS-TIMESTAMP", ts}, {"OK-ACCESS-PASSPHRASE", pw}, {"x-simulated-trading", "1"}};
        } else headers = new String[][]{{"x-simulated-trading", "1"}};
        return http(host(c) + path, method, "POST".equals(method) ? b : null, headers);
    }

    private static String http(String url, String method, String body, String[][] headers) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        try {
            con.setConnectTimeout(10000);
            con.setReadTimeout(20000);
            con.setRequestMethod(method);
            con.setRequestProperty("Accept", "application/json");
            con.setRequestProperty("Content-Type", "application/json");
            if (headers != null) for (String[] h : headers) con.setRequestProperty(h[0], h[1]);
            if (body != null) {
                con.setDoOutput(true);
                try (OutputStream o = con.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
            }
            int code = con.getResponseCode();
            InputStream in = code >= 400 ? con.getErrorStream() : con.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (in != null) { byte[] buf = new byte[16384]; int n; while ((n = in.read(buf)) > 0) out.write(buf, 0, n); in.close(); }
            String s = out.toString("UTF-8");
            if (s.trim().startsWith("{")) return s;
            return errJson("HTTP " + code);
        } finally { con.disconnect(); }
    }
}
