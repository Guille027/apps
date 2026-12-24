package com.gille.surcolocal;

import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;

/** YouTube desde el propio móvil: lo mismo que yt.js del servidor, sin yt-dlp */
class Yt {
    static String BASE = "https://www.youtube.com", MUSIC = "https://music.youtube.com";
    static final String WEB = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36";
    static final String[][] CLIENTES = {
        {"VISIONOS", "101", "1.02", "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15", "{\"deviceMake\":\"Apple\",\"deviceModel\":\"RealityDevice17,1\",\"osName\":\"visionOS\",\"osVersion\":\"26.5.23O471\"}"},
        {"IOS", "5", "21.26.4", "com.google.ios.youtube/21.26.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)", "{\"deviceMake\":\"Apple\",\"deviceModel\":\"iPhone16,2\",\"osName\":\"iPhone\",\"osVersion\":\"18.3.2.22D82\"}"},
        {"IOS_PRODUCER", "92", "0.147.945", "com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)", "{\"deviceMake\":\"Apple\",\"deviceModel\":\"iPhone16,2\",\"osName\":\"iPhone\",\"osVersion\":\"18.3.2.22D82\"}"},
        {"ANDROID_VR", "28", "1.65.10", "com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip", "{\"deviceMake\":\"Oculus\",\"deviceModel\":\"Quest 3\",\"androidSdkVersion\":32,\"osName\":\"Android\",\"osVersion\":\"12L\"}"},
    };
    static class Enlace { String url, ua; long total, t = System.currentTimeMillis(); }
    static final ExecutorService HILOS = Executors.newCachedThreadPool(r -> { Thread t = new Thread(r); t.setDaemon(true); return t; });
    static volatile String visitante;
    static final Map<String, Future<Enlace>> enlaces = new ConcurrentHashMap<>();
    static final Map<String, String> vistos = new ConcurrentHashMap<>();
    static final Set<String> malos = ConcurrentHashMap.newKeySet();

    static byte[] lee(InputStream i) throws IOException { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[32768]; int n; while ((n = i.read(b)) > 0) o.write(b, 0, n); i.close(); return o.toByteArray(); }

    static HttpURLConnection con(String u, String ua, int ms) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection(); c.setConnectTimeout(ms); c.setReadTimeout(ms); c.setRequestProperty("User-Agent", ua); return c;
    }
    static String trae(String u, String ua, int ms) throws IOException {
        HttpURLConnection c = con(u, ua, ms); c.setRequestProperty("Accept-Language", "es-ES,es"); if (c.getResponseCode() >= 400) throw new IOException("HTTP " + c.getResponseCode()); return new String(lee(c.getInputStream()), StandardCharsets.UTF_8);
    }
    static String manda(String u, String ua, JSONObject b, int ms, String... cab) throws IOException {
        HttpURLConnection c = con(u, ua, ms); c.setRequestMethod("POST"); c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json");
        for (int i = 0; i + 1 < cab.length; i += 2) if (cab[i + 1] != null) c.setRequestProperty(cab[i], cab[i + 1]);
        try (OutputStream o = c.getOutputStream()) { o.write(b.toString().getBytes(StandardCharsets.UTF_8)); }
        if (c.getResponseCode() >= 400) throw new IOException("HTTP " + c.getResponseCode());
        return new String(lee(c.getInputStream()), StandardCharsets.UTF_8);
    }

    static Enlace cliente(String v, String[] c, boolean ligero) throws Exception {
        JSONObject cl = new JSONObject(c[4]).put("clientName", c[0]).put("clientVersion", c[2]).put("hl", "es").put("gl", "ES"); String vis = visitante;
        if (vis != null) cl.put("visitorData", vis);
        JSONObject b = new JSONObject().put("context", new JSONObject().put("client", cl)).put("videoId", v).put("contentCheckOk", true).put("racyCheckOk", true);
        JSONObject o = new JSONObject(manda(BASE + "/youtubei/v1/player?prettyPrint=false", c[3], b, 9000, "X-YouTube-Client-Name", c[1], "X-YouTube-Client-Version", c[2], "X-Goog-Visitor-Id", vis));
        JSONObject rc = o.optJSONObject("responseContext"); if (vis == null && rc != null && rc.has("visitorData")) visitante = rc.getString("visitorData");
        JSONObject ps = o.optJSONObject("playabilityStatus"), sd = o.optJSONObject("streamingData");
        if (ps == null || !"OK".equals(ps.optString("status")) || sd == null) throw new IOException(c[0] + " no");
        JSONArray fs = sd.optJSONArray("adaptiveFormats"); String mejor = null; int tasa = ligero ? Integer.MAX_VALUE : -1;
        for (int i = 0; fs != null && i < fs.length(); i++) {
            JSONObject f = fs.getJSONObject(i); if (!f.optString("mimeType").startsWith("audio/mp4") || !f.has("url")) continue;
            int r = f.optInt("bitrate"); if (ligero ? r < tasa : r > tasa) { tasa = r; mejor = f.getString("url"); }
        }
        if (mejor == null) throw new IOException(c[0] + " sin audio");
        HttpURLConnection t = con(mejor, c[3], 7000); t.setRequestProperty("Range", "bytes=0-1023");
        if (t.getResponseCode() != 206) { t.disconnect(); throw new IOException(c[0] + " " + t.getResponseCode()); }
        String cr = t.getHeaderField("Content-Range"); lee(t.getInputStream());
        Enlace e = new Enlace(); e.url = mejor; e.ua = c[3]; e.total = Long.parseLong(cr.substring(cr.lastIndexOf('/') + 1)); return e;
    }

    /** Carrera entre clientes: gana el primero que deje leer */
    static Enlace enlace(String v, boolean ligero, boolean nuevo) throws Exception {
        String k = v + (ligero ? "-" : ""); Future<Enlace> f = nuevo ? null : enlaces.get(k);
        if (f != null) try { Enlace e = f.get(); if (System.currentTimeMillis() - e.t < 4 * 3600000L) return e; } catch (ExecutionException x) { enlaces.remove(k, f); }
        FutureTask<Enlace> n = new FutureTask<>(() -> {
            List<Callable<Enlace>> l = new ArrayList<>(); for (String[] c : CLIENTES) if (!(malos.contains(v) && c[0].equals("ANDROID_VR"))) l.add(() -> cliente(v, c, ligero));
            try { return HILOS.invokeAny(l, 20, TimeUnit.SECONDS); } catch (ExecutionException x) { visitante = null; return HILOS.invokeAny(l, 20, TimeUnit.SECONDS); }
        });
        if (nuevo) enlaces.put(k, n); else { Future<Enlace> y = enlaces.putIfAbsent(k, n); if (y != null && y != f) return y.get(); if (y != null) enlaces.put(k, n); }
        n.run();
        try { return n.get(); } catch (ExecutionException x) { enlaces.remove(k, n); throw new IOException("YouTube no ha dado el audio", x); }
    }

    static String texto(JSONObject x) { if (x == null) return ""; if (x.has("simpleText")) return x.optString("simpleText"); StringBuilder s = new StringBuilder(); JSONArray r = x.optJSONArray("runs"); for (int i = 0; r != null && i < r.length(); i++) s.append(r.optJSONObject(i).optString("text")); return s.toString(); }
    static int segundos(String l) { int s = 0; if (l.isEmpty()) return 0; for (String p : l.split(":")) try { s = s * 60 + Integer.parseInt(p.trim()); } catch (NumberFormatException e) { return 0; } return s; }
    static final Pattern SOBRA = Pattern.compile("\\s*[(\\[][^)\\]]*(official|oficial|video|vídeo|audio|lyric|letra|visuali[sz]er|hd|4k|remaster)[^)\\]]*[)\\]]", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    static void anda(Object x, JSONArray out) throws JSONException {
        if (out.length() >= 20) return;
        if (x instanceof JSONArray) { JSONArray a = (JSONArray) x; for (int i = 0; i < a.length(); i++) anda(a.get(i), out); }
        else if (x instanceof JSONObject) {
            JSONObject o = (JSONObject) x, vr = o.optJSONObject("videoRenderer");
            if (vr != null && vr.has("videoId")) {
                String id = vr.getString("videoId"), t = texto(vr.optJSONObject("title")), ch = texto(vr.optJSONObject("ownerText")), l = texto(vr.optJSONObject("lengthText")); if (t.isEmpty()) return;
                int d = t.indexOf(" - "); String ar = d > 0 ? t.substring(0, d).trim() : ch.replace(" - Topic", "").replaceAll("VEVO$", "").trim(), so = SOBRA.matcher(d > 0 ? t.substring(d + 3) : t).replaceAll("").trim();
                out.put(new JSONObject().put("id", id).put("title", t).put("channel", ch).put("length", l).put("secs", segundos(l)).put("artist", ar).put("song", so.isEmpty() ? t : so).put("thumb", "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg")); return;
            }
            for (Iterator<String> k = o.keys(); k.hasNext(); ) anda(o.get(k.next()), out);
        }
    }
    static JSONObject ctx(String n, String v) throws JSONException { return new JSONObject().put("client", new JSONObject().put("clientName", n).put("clientVersion", v).put("hl", "es").put("gl", "ES")); }
    static JSONArray busca(String q) throws Exception {
        JSONArray out = new JSONArray(); anda(new JSONObject(manda(BASE + "/youtubei/v1/search?prettyPrint=false", WEB, new JSONObject().put("context", ctx("WEB", "2.20260901.00.00")).put("query", q).put("params", "EgIQAQ%3D%3D"), 12000, "Origin", "https://www.youtube.com")), out); return out;
    }
    static final Pattern VID = Pattern.compile("\"videoId\":\\s*\"([A-Za-z0-9_-]{11})\""), TIPO = Pattern.compile("\"musicVideoType\":\\s*\"(MUSIC_VIDEO_TYPE_\\w+)\"");
    /** La mejor versión: primero el audio oficial de YouTube Music */
    static String encuentra(String t, String a) {
        String q = (a.split(",")[0].trim() + " " + t).trim(), k = q.toLowerCase(Locale.ROOT); if (q.isEmpty()) return null; String y = vistos.get(k); if (y != null) return y;
        String atv = null, omv = null;
        try {
            String s = manda(MUSIC + "/youtubei/v1/search?prettyPrint=false", WEB, new JSONObject().put("context", ctx("WEB_REMIX", "1.20260901.01.00")).put("query", q), 12000, "Origin", "https://music.youtube.com");
            Matcher m = VID.matcher(s);
            while (atv == null && m.find()) { Matcher z = TIPO.matcher(s.substring(m.start(), Math.min(s.length(), m.start() + 900))); String tp = z.find() ? z.group(1) : ""; if (tp.endsWith("_ATV")) atv = m.group(1); else if (tp.endsWith("_OMV") && omv == null) omv = m.group(1); }
        } catch (Exception e) { /* se prueba con la búsqueda normal */ }
        String id = atv != null ? atv : omv;
        if (id == null) try { JSONArray r = busca(q); if (r.length() > 0) id = r.getJSONObject(0).getString("id"); } catch (Exception e) { return null; }
        if (id != null) { if (vistos.size() > 5000) vistos.clear(); vistos.put(k, id); } return id;
    }
    static String otra(String q, String no) {
        malos.add(no); enlaces.remove(no); enlaces.remove(no + "-"); vistos.values().remove(no);
        for (String s : new String[]{q, q + " audio", q + " lyrics"}) try { JSONArray r = busca(s); for (int i = 0; i < r.length(); i++) { String id = r.getJSONObject(i).getString("id"); if (!malos.contains(id)) return id; } } catch (Exception e) { /* siguiente */ }
        return null;
    }

    static JSONObject spotify(String link) throws Exception {
        Matcher m = Pattern.compile("(playlist|album|track)[/:]([A-Za-z0-9]{10,40})").matcher(link); if (!m.find()) throw new Error("Ese enlace no es de una playlist o un álbum");
        Error no = new Error("No pude leer ese enlace. Comprueba que la playlist es pública"); JSONObject e;
        try {
            Matcher x = Pattern.compile("<script id=\"__NEXT_DATA__\" type=\"application/json\">([\\s\\S]*?)</script>").matcher(trae("https://open.spotify.com/embed/" + m.group(1) + "/" + m.group(2), "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", 15000)); x.find();
            e = new JSONObject(x.group(1)).getJSONObject("props").getJSONObject("pageProps").getJSONObject("state").getJSONObject("data").getJSONObject("entity");
        } catch (Exception z) { throw no; }
        String n = e.optString("name", e.optString("title", "Spotify")); JSONArray cs = new JSONArray(), tl = e.optJSONArray("trackList");
        if (m.group(1).equals("track")) { JSONArray as = e.optJSONArray("artists"); cs.put(new JSONObject().put("song", n).put("artist", as != null && as.length() > 0 ? as.getJSONObject(0).optString("name") : quien(e.optString("subtitle"))).put("secs", e.optLong("duration") / 1000)); }
        else for (int i = 0; tl != null && i < tl.length(); i++) { JSONObject t = tl.getJSONObject(i); if (t.optString("title").isEmpty()) continue; cs.put(new JSONObject().put("song", t.getString("title")).put("artist", quien(t.optString("subtitle"))).put("secs", t.optLong("duration") / 1000)); }
        if (cs.length() == 0) throw no;
        String foto = null; int an = -1; JSONObject ca = e.optJSONObject("coverArt"), vi = e.optJSONObject("visualIdentity"); JSONArray ss = ca != null ? ca.optJSONArray("sources") : null; if (ss == null || ss.length() == 0) ss = vi != null ? vi.optJSONArray("image") : null;
        for (int i = 0; ss != null && i < ss.length(); i++) { JSONObject f = ss.getJSONObject(i); int w = f.optInt("width", f.optInt("maxWidth")); if (w >= an) { an = w; foto = f.optString("url", null); } }
        return new JSONObject().put("nombre", n).put("cover", foto == null ? JSONObject.NULL : foto).put("album", m.group(1).equals("album")).put("canciones", cs).put("cortada", m.group(1).equals("playlist") && cs.length() >= 100);
    }
    static String quien(String s) { return s.replace('\u00a0', ' ').split(",")[0].trim(); }
    /** Fallo con un texto que se le enseña a la persona */
    static class Error extends Exception { Error(String t) { super(t); } }
}
