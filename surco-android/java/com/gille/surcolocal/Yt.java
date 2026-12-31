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
    /** YouTube a veces dice que no sin motivo: las búsquedas se repiten un par de veces */
    static String manda(String u, String ua, JSONObject b, int ms, String... cab) throws IOException {
        for (int k = 0; ; k++) try { return manda1(u, ua, b, ms, cab); } catch (IOException e) { if (k >= 3 || !u.contains("/search") || !String.valueOf(e.getMessage()).startsWith("HTTP ")) throw e; try { Thread.sleep(200L * (k + 1)); } catch (InterruptedException x) { throw e; } }
    }
    /** ¿Qué canción es? Se manda la huella (picos de sonido), no la grabación */
    static JSONObject reconoce(String h, int ms) throws Exception {
        if (!h.matches("[A-Za-z0-9+/]{80,50000}={0,2}") || ms < 1000 || ms > 20000) throw new Error("Huella incorrecta");
        String u = java.util.UUID.randomUUID().toString().toUpperCase(Locale.ROOT), v = java.util.UUID.randomUUID().toString().toUpperCase(Locale.ROOT);
        JSONObject b = new JSONObject().put("timezone", "Europe/Madrid").put("signature", new JSONObject().put("uri", "data:audio/vnd.shazam.sig;base64," + h).put("samplems", ms)).put("timestamp", System.currentTimeMillis()).put("context", new JSONObject()).put("geolocation", new JSONObject());
        JSONObject t = new JSONObject(manda1("https://amp.shazam.com/discovery/v5/es/ES/iphone/-/tag/" + u + "/" + v + "?sync=true&webv3=true&sampling=true&connected=&shazamapiversion=v3&sharehub=true&hubv5minorversion=v5.1&hidelb=true&video=v3", WEB, b, 10000, "X-Shazam-Platform", "IPHONE", "X-Shazam-AppVersion", "14.1.0", "Accept-Language", "es-ES")).optJSONObject("track");
        if (t == null || t.optString("title").isEmpty()) return new JSONObject().put("song", JSONObject.NULL);
        JSONObject i = t.optJSONObject("images"); return new JSONObject().put("song", t.optString("title")).put("artist", t.optString("subtitle")).put("cover", i == null || i.optString("coverart").isEmpty() ? JSONObject.NULL : i.optString("coverart"));
    }
    static String manda1(String u, String ua, JSONObject b, int ms, String... cab) throws IOException {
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
    static final Pattern VID = Pattern.compile("\"videoId\":\\s*\"([A-Za-z0-9_-]{11})\""), TIPO = Pattern.compile("\"musicVideoType\":\\s*\"MUSIC_VIDEO_TYPE_(\\w+)\""), DURA = Pattern.compile("\\b(?:\\d+:)?\\d{1,2}:\\d{2}\\b");
    static void pon(List<Elige.Cand> out, JSONObject x, String id, String titulo, String sub) {
        String j = x.toString(); Matcher m = VID.matcher(j), t = TIPO.matcher(j), d = DURA.matcher(sub); if (id.isEmpty() && m.find()) id = m.group(1); String tipo = t.find() ? t.group(1) : ""; if (id.isEmpty() || titulo.isEmpty() || tipo.contains("PODCAST")) return; for (Elige.Cand c : out) if (c.id.equals(id)) return;
        Elige.Cand c = new Elige.Cand(); c.id = id; c.titulo = titulo; c.sub = sub; if (tipo.equals("ATV") || tipo.equals("OMV")) c.tipo = tipo; while (d.find()) c.secs = segundos(d.group()); out.add(c);
    }
    static String columnas(JSONArray a, String que, int desde) { StringBuilder s = new StringBuilder(); for (int i = desde; a != null && i < a.length(); i++) { JSONObject f = a.optJSONObject(i).optJSONObject(que); if (f != null) s.append(texto(f.optJSONObject("text"))).append(" • "); } return s.toString(); }
    static void andaMusica(Object x, List<Elige.Cand> out) throws JSONException {
        if (x instanceof JSONArray) { JSONArray a = (JSONArray) x; for (int i = 0; i < a.length(); i++) andaMusica(a.get(i), out); }
        else if (x instanceof JSONObject) {
            JSONObject o = (JSONObject) x, l = o.optJSONObject("musicResponsiveListItemRenderer"), c = o.optJSONObject("musicCardShelfRenderer");
            if (l != null) { JSONArray f = l.optJSONArray("flexColumns"); JSONObject p = l.optJSONObject("playlistItemData"), t = f == null || f.length() == 0 ? null : f.getJSONObject(0).optJSONObject("musicResponsiveListItemFlexColumnRenderer"); pon(out, l, p == null ? "" : p.optString("videoId"), t == null ? "" : texto(t.optJSONObject("text")), columnas(f, "musicResponsiveListItemFlexColumnRenderer", 1) + columnas(l.optJSONArray("fixedColumns"), "musicResponsiveListItemFixedColumnRenderer", 0)); return; }
            if (c != null) { JSONObject t = c.optJSONObject("title"); if (t != null && t.toString().contains("\"videoId\"")) pon(out, t, "", texto(t), texto(c.optJSONObject("subtitle"))); if (c.has("contents")) andaMusica(c.get("contents"), out); return; }
            for (Iterator<String> k = o.keys(); k.hasNext(); ) andaMusica(o.get(k.next()), out);
        }
    }
    static List<Elige.Cand> musica(String q, String params) throws Exception {
        JSONObject b = new JSONObject().put("context", ctx("WEB_REMIX", "1.20260901.01.00")).put("query", q); if (params != null) b.put("params", params);
        List<Elige.Cand> out = new ArrayList<>(); andaMusica(new JSONObject(manda(MUSIC + "/youtubei/v1/search?prettyPrint=false", WEB, b, 12000, "Origin", "https://music.youtube.com")), out); return out;
    }
    static Elige.Cand deVideo(JSONObject v) { Elige.Cand c = new Elige.Cand(); c.id = v.optString("id"); c.titulo = v.optString("title"); c.sub = v.optString("channel"); c.secs = v.optInt("secs"); if (c.sub.endsWith(" - Topic")) c.tipo = "ATV"; c.oficial = c.sub.toUpperCase(Locale.ROOT).endsWith("VEVO"); return c; }
    static List<Elige.Cand> normal(String q) throws Exception { JSONArray r = busca(q); List<Elige.Cand> o = new ArrayList<>(); for (int i = 0; i < r.length(); i++) o.add(deVideo(r.getJSONObject(i))); return o; }
    /** Lo que dura de verdad, según Deezer */
    static int duracion(Elige.Pide p, String a) throws Exception {
        JSONArray d = new JSONObject(trae("https://api.deezer.com/search?limit=15&q=" + java.net.URLEncoder.encode((a.split(",")[0] + " " + p.n).trim(), "UTF-8"), WEB, 3000)).optJSONArray("data"); Elige.Pide z = new Elige.Pide(); z.n = p.n; z.tipos = p.tipos; z.as = p.as;
        for (int i = 0; d != null && i < d.length(); i++) { JSONObject x = d.getJSONObject(i), ar = x.optJSONObject("artist"); Elige.Cand c = new Elige.Cand(); c.titulo = x.optString("title"); c.sub = ar == null ? "" : ar.optString("name"); Elige.nota(z, c); if (!c.mal && c.n >= 70 && Elige.llano(x.optString("title_short", c.titulo)).equals(p.n)) return x.optInt("duration"); } return 0;
    }
    static <T> T espera(Future<T> f, T si, long fin) { try { return f.get(Math.max(1, fin - System.currentTimeMillis()), TimeUnit.MILLISECONDS); } catch (Exception e) { return si; } }
    /** Candidatas para una canción, de mejor a peor. rapido = se para en cuanto hay una segura */
    static List<Elige.Cand> candidatas(String t, String a, int secs, boolean rapido) {
        String q = (a.split(",")[0].trim() + " " + t).trim(); Elige.Pide p = Elige.pide(t, a, secs); List<Elige.Cand> no = new ArrayList<>();
        Future<List<Elige.Cand>> w = HILOS.submit(() -> normal(q)), m = HILOS.submit(() -> musica(q, null)), s = HILOS.submit(() -> musica(q, "EgWKAQIIAWoMEA4QChADEAQQCRAF")); Future<Integer> d = HILOS.submit(() -> duracion(p, a));
        Map<String, Elige.Cand> u = new LinkedHashMap<>(); int du; long fin = System.currentTimeMillis() + 10000; du = espera(d, 0, fin - 6500); if (du > 20) p.secs.add(du);
        for (List<Elige.Cand> l : Arrays.asList(espera(s, no, fin - 2500), espera(m, no, fin - 2500))) une(u, l);
        if (rapido) { List<Elige.Cand> l = Elige.ordena(p, new ArrayList<>(u.values())); if (!l.isEmpty() && !l.get(0).mal && l.get(0).tipo.equals("ATV") && l.get(0).n >= 95) return l; }
        une(u, espera(w, no, fin)); return Elige.ordena(p, new ArrayList<>(u.values()));
    }
    static void une(Map<String, Elige.Cand> u, List<Elige.Cand> l) { for (Elige.Cand c : l) { Elige.Cand y = u.get(c.id); if (y == null) u.put(c.id, c); else { if (y.secs == 0) y.secs = c.secs; if (y.tipo.equals("UGC")) y.tipo = c.tipo; y.oficial |= c.oficial; } } }
    /** La versión normal de «artista - canción» */
    static String encuentra(String t, String a, int secs) {
        String k = (a.split(",")[0].trim() + " " + t).trim().toLowerCase(Locale.ROOT); if (k.isEmpty()) return null; String y = vistos.get(k); if (y != null) return y;
        List<Elige.Cand> l = candidatas(t, a, secs, true); String id = l.isEmpty() ? null : l.get(0).id;
        if (id != null) { if (vistos.size() > 5000) vistos.clear(); vistos.put(k, id); } return id;
    }
    /** ¿El vídeo que tenía apuntado es otra versión? Devuelve el bueno, o el mismo si ya estaba bien */
    static String revisa(String v, String t, String a, int secs) throws Exception {
        String mejor = encuentra(t, a, secs); if (mejor == null) throw new IOException("sin resultados"); if (mejor.equals(v)) return v;
        for (Elige.Cand c : normal("\"" + v + "\"")) if (c.id.equals(v)) { Elige.nota(Elige.pide(t, a, 0), c); return c.mal ? mejor : v; } return v;
    }
    static JSONArray versiones(String t, String a, int secs) throws JSONException { JSONArray o = new JSONArray(); for (Elige.Cand c : candidatas(t, a, secs, false)) { if (o.length() >= 12) break; o.put(new JSONObject().put("id", c.id).put("titulo", c.titulo).put("canal", c.sub).put("secs", c.secs).put("oficial", !c.tipo.equals("UGC"))); } return o; }
    static String otra(String q, String no, String t, String a, int secs) {
        malos.add(no); enlaces.remove(no); enlaces.remove(no + "-"); vistos.values().remove(no);
        if (!t.isEmpty()) for (Elige.Cand c : candidatas(t, a, secs, false)) if (!malos.contains(c.id)) return c.id;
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
