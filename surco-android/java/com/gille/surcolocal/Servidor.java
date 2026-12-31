package com.gille.surcolocal;

import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;

/** El trocito de servidor que hace falta dentro del móvil. Solo escucha en el propio aparato. */
class Servidor {
    static final int PUERTO = 47822;
    interface Archivos { InputStream abre(String ruta) throws IOException; }
    final Archivos archivos; final ServerSocket s;
    Servidor(Archivos a) throws IOException {
        archivos = a; s = new ServerSocket(); s.setReuseAddress(true); s.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PUERTO), 64);
        Thread t = new Thread(() -> { while (!s.isClosed()) try { Socket c = s.accept(); Yt.HILOS.execute(() -> atiende(c)); } catch (IOException e) { if (s.isClosed()) return; } }, "surco"); t.setDaemon(true); t.start();
    }
    void atiende(Socket c) {
        try (Socket x = c) {
            x.setSoTimeout(15000); x.setTcpNoDelay(true); BufferedReader r = new BufferedReader(new InputStreamReader(x.getInputStream(), StandardCharsets.ISO_8859_1)); OutputStream o = new BufferedOutputStream(x.getOutputStream(), 65536);
            String l = r.readLine(); if (l == null) return; String[] p = l.split(" "); String rango = null, host = "", h;
            while ((h = r.readLine()) != null && !h.isEmpty()) { String b = h.toLowerCase(Locale.ROOT); if (b.startsWith("range:")) rango = b.substring(6).trim(); else if (b.startsWith("host:")) host = b.substring(5).trim(); }
            if (p.length < 2 || !host.equals("127.0.0.1:" + PUERTO)) { manda(o, 403, "text/plain", new byte[0]); return; }
            boolean cab = p[0].equals("HEAD"); if (!cab && !p[0].equals("GET")) { json(o, 404, new JSONObject().put("error", "No existe")); return; }
            int i = p[1].indexOf('?'); String ruta = i < 0 ? p[1] : p[1].substring(0, i); Map<String, String> q = new HashMap<>();
            if (i >= 0) for (String k : p[1].substring(i + 1).split("&")) { int e = k.indexOf('='); if (e > 0) q.put(k.substring(0, e), URLDecoder.decode(k.substring(e + 1).replace("+", "%2B"), "UTF-8")); }
            try { if (ruta.startsWith("/api/audio/")) audio(o, ruta.substring(11), rango, q.get("c"), cab); else if (ruta.startsWith("/api/")) json(o, 200, api(ruta, q)); else web(o, ruta); }
            catch (Yt.Error e) { json(o, 422, new JSONObject().put("error", e.getMessage())); }
            catch (SocketException e) { /* la página ha dejado de leer */ }
            catch (Exception e) { json(o, 502, new JSONObject().put("error", "No se ha podido: " + e.getMessage())); }
        } catch (Exception e) { /* conexión cortada */ }
    }
    static String q(Map<String, String> m, String k) { String v = m.get(k); return v == null ? "" : v.length() > 200 && !k.equals("c") && !k.equals("r") && !k.equals("u") ? v.substring(0, 200) : v; }
    static boolean video(String v) { return v.matches("[A-Za-z0-9_-]{11}"); }
    static int num(Map<String, String> m) { try { return Integer.parseInt(q(m, "s")); } catch (NumberFormatException e) { return 0; } }
    static Object n(Object x) { return x == null ? JSONObject.NULL : x; }

    Object api(String p, Map<String, String> m) throws Exception {
        switch (p) {
            case "/api/deezer": { String r = q(m, "r"); if (!r.matches("(?i)[a-z0-9/_-]+(\\?[^\\s#]*)?") || r.contains("//")) throw new Yt.Error("Consulta incorrecta"); return new JSONObject(Yt.trae("https://api.deezer.com/" + r, Yt.WEB, 10000)); }
            case "/api/yt/buscar": return Yt.busca(q(m, "q"));
            case "/api/yt/encontrar": return new JSONObject().put("id", n(Yt.encuentra(q(m, "t"), q(m, "a"), num(m))));
            case "/api/yt/otra": return new JSONObject().put("id", n(Yt.otra(q(m, "q"), q(m, "no"), q(m, "t"), q(m, "a"), num(m))));
            case "/api/yt/versiones": return Yt.versiones(q(m, "t"), q(m, "a"), num(m));
            case "/api/yt/abrir": { String v = q(m, "v"); if (!video(v)) v = Yt.encuentra(q(m, "t"), q(m, "a"), num(m)); for (int k = 0; v != null; k++) try { Yt.enlace(v, false, false); break; } catch (Exception e) { if (k > 1 || q(m, "t").isEmpty()) throw e; v = Yt.otra((q(m, "a") + " " + q(m, "t")).trim(), v, q(m, "t"), q(m, "a"), num(m)); } return new JSONObject().put("id", n(v)); }
            case "/api/yt/calentar": {
                JSONArray c = new JSONArray(q(m, "c")), ids = new JSONArray(); boolean au = "1".equals(m.get("audio")); List<Future<String>> f = new ArrayList<>();
                for (int i = 0; i < Math.min(12, c.length()); i++) { JSONArray x = c.getJSONArray(i); f.add(Yt.HILOS.submit(() -> video(x.optString(0)) ? (x.optInt(4) == 1 ? Yt.revisa(x.optString(0), x.optString(1), x.optString(2), x.optInt(3)) : x.optString(0)) : Yt.encuentra(x.optString(1), x.optString(2), x.optInt(3)))); }
                for (Future<String> x : f) { String v = null; try { v = x.get(); } catch (ExecutionException e) { /* esa no */ } ids.put(n(v)); }
                if (au) for (int i = 0; i < Math.min(3, ids.length()); i++) { String v = ids.optString(i); if (video(v)) Yt.HILOS.execute(() -> { try { Yt.enlace(v, false, false); } catch (Exception e) { /* ya se verá al ponerla */ } }); }
                return new JSONObject().put("ids", ids);
            }
            case "/api/reconoce": return Yt.reconoce(q(m, "c"), num(m));
            case "/api/spotify": return Yt.spotify(q(m, "u"));
        }
        throw new Yt.Error("No existe");
    }

    static final int TROZO = 1 << 20;
    void audio(OutputStream o, String v, String rango, String calidad, boolean cab) throws Exception {
        if (!video(v)) throw new Yt.Error("Vídeo incorrecto"); boolean lig = "64".equals(calidad); Yt.Enlace e = Yt.enlace(v, lig, false);
        long a = 0, b = e.total - 1; boolean par = false;
        if (rango != null && rango.matches("bytes=\\d*-\\d*") && rango.length() > 7) {
            String[] x = rango.substring(6).split("-", -1); if (x[0].isEmpty()) a = Math.max(0, e.total - Long.parseLong(x[1])); else { a = Long.parseLong(x[0]); if (!x[1].isEmpty()) b = Math.min(b, Long.parseLong(x[1])); } par = true;
            if (a > b) { o.write(("HTTP/1.1 416 X\r\nContent-Range: bytes */" + e.total + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").getBytes()); o.flush(); return; }
        }
        InputStream in = cab ? null : trozo(e, a, Math.min(b, a + TROZO - 1));
        if (!cab && in == null) { e = Yt.enlace(v, lig, true); in = trozo(e, a, Math.min(b, a + TROZO - 1)); if (in == null) throw new IOException("YouTube ha cortado"); }
        o.write(("HTTP/1.1 " + (par ? "206 Partial Content" : "200 OK") + "\r\nContent-Type: audio/mp4\r\nAccept-Ranges: bytes\r\nCache-Control: no-store\r\nContent-Length: " + (b - a + 1) + "\r\n" + (par ? "Content-Range: bytes " + a + "-" + b + "/" + e.total + "\r\n" : "") + "Connection: close\r\n\r\n").getBytes());
        byte[] buf = new byte[32768]; int fallos = 0;
        while (!cab && a <= b) {
            int k;
            try { if (in == null) { if (fallos > 0) e = Yt.enlace(v, lig, true); in = trozo(e, a, Math.min(b, a + TROZO - 1)); if (in == null) throw new EOFException("sin datos"); } k = in.read(buf); }
            catch (IOException x) { in = null; if (++fallos > 4) throw x; Thread.sleep(400L * fallos); continue; }   // un corte de red: se retoma por donde iba
            if (k < 0) { in.close(); in = null; continue; }
            o.write(buf, 0, k); a += k; fallos = 0;   // si la página ya no lee, esto falla y se acaba
        }
        o.flush();
    }
    static InputStream trozo(Yt.Enlace e, long a, long b) throws IOException { HttpURLConnection c = Yt.con(e.url, e.ua, 12000); c.setRequestProperty("Range", "bytes=" + a + "-" + b); if (c.getResponseCode() != 206) { c.disconnect(); return null; } return c.getInputStream(); }

    void web(OutputStream o, String r) throws IOException {
        String f = r.equals("/") ? "index.html" : r.substring(1); if (!f.matches("[\\w.-]+")) { manda(o, 404, "text/plain", new byte[0]); return; }
        byte[] b; try { b = Yt.lee(archivos.abre(f)); } catch (IOException e) { manda(o, 404, "text/plain", new byte[0]); return; }
        String x = f.substring(f.lastIndexOf('.') + 1), t = x.equals("html") ? "text/html; charset=utf-8" : x.equals("js") ? "text/javascript; charset=utf-8" : x.equals("css") ? "text/css; charset=utf-8" : x.equals("png") ? "image/png" : x.equals("woff2") ? "font/woff2" : x.equals("json") ? "application/json" : "application/octet-stream";
        manda(o, 200, t, b);
    }
    static void json(OutputStream o, int c, Object j) throws IOException { manda(o, c, "application/json; charset=utf-8", j.toString().getBytes(StandardCharsets.UTF_8)); }
    static void manda(OutputStream o, int c, String t, byte[] b) throws IOException { o.write(("HTTP/1.1 " + c + " X\r\nContent-Type: " + t + "\r\nContent-Length: " + b.length + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n").getBytes()); o.write(b); o.flush(); }
}
