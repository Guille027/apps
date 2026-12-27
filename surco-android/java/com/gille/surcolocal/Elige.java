package com.gille.surcolocal;
import java.text.Normalizer; import java.util.*; import java.util.regex.*;
/** Cuál de los resultados de YouTube es de verdad la canción. Misma lógica que surco-servidor/elige.js: si se cambia una, se cambia la otra. */
class Elige {
    static final Pattern NEUTRO = Pattern.compile("\\b((19|20)\\d\\d )?(digital )?remaster(ed|izad[oa]|izacion)?( version)?( (19|20)\\d\\d)?\\b|\\b(19|20)\\d\\d (stereo |mono )?(mix|version)\\b|\\b(stereo|mono|original|album|single|radio|explicit|clean|main) (mix|version|edit)\\b|\\b(official|oficial|video|videoclip|clip|audio|lyrics?|letra|visuali[sz]er|hd|hq|4k|mv|m v|explicit|topic|vevo|from|deluxe|edition|bonus track)\\b");
    static final Map<String, Pattern> TIPOS = new LinkedHashMap<>();
    static {
        TIPOS.put("sinvoz", Pattern.compile("\\b(instrumental(es)?|karaoke|backing track|sin voz|pista|no vocals?|without vocals|off vocal|minus one|beat|type beat|isolated|stems?|multitracks?|playback)\\b"));
        TIPOS.put("vivo", Pattern.compile("\\b(live|en vivo|en directo|directo|ao vivo|concierto|concert|unplugged|tour|festival|sessions?|sesion|bbc|tiny desk|glastonbury|lollapalooza|coachella|pro ?shot|soundcheck|rooftop|snl|letterman|jools|actuacion|performance|tve|gala|awards|premios)\\b"));
        TIPOS.put("remix", Pattern.compile("\\b(remix(es)?|rmx|bootleg|mash ?up|mix|megamix|rework|flip|extended|club|dub|vip|medley|mixed|transicion|transition|dj set|edit)\\b"));
        TIPOS.put("rara", Pattern.compile("\\b(sped up|speed up|spedup|nightcore|slowed|reverb|8d|16d|bass ?boosted|lo ?fi|daycore|pitch(ed)?|\\d{3} ?hz|muffled|1 hour|1 hora|10 hours?|10 horas|una hora|one hour|loop(ed)?|ai cover|ia cover|suno)\\b"));
        TIPOS.put("acustica", Pattern.compile("\\b(acoustic|acustic[oa]|piano|orchestral|orquesta(l)?|symphon\\w+|sinfonic[oa]|strings|string quartet|guitar|guitarra|violin|cello|sax|a ?cappella|acapella|stripped|music box|ukulele|harp)\\b"));
        TIPOS.put("toma", Pattern.compile("\\b(demo|take \\d+|take|outtakes?|early version|rehearsal|ensayo|alternat\\w+|reprise|unreleased|leak(ed)?|snippet|preview|teaser|adelanto|intro|outro|interlude|esher)\\b"));
        TIPOS.put("otros", Pattern.compile("\\b(covers?|version de|tribute|tributo|homenaje|in the style of|made famous|originally|choir|coro|reaction|reaccion|reacciona|reacting|tutorial|lesson|clase|how to|como tocar|chords|acordes|tabs?|drum|bass|parod(y|ia)|explained|explicacion|analysis|analisis|making of|behind the|interview|entrevista|trailer|full album|full ep|ep completo|long version|version larga|album completo|disco completo|playlist|podcast|episodio|review|cantando|canta|sings|singing|kids|lullaby|nanas?|cartoon|simlish)\\b"));
    }
    static final Pattern PARTE = Pattern.compile("^(.{2,}?)(\\s*[\\(\\[].*|\\s+[-–—]\\s+.*|\\s+(?:feat|ft)\\.?\\s.*)$", Pattern.CASE_INSENSITIVE | Pattern.DOTALL), SEPARA = Pattern.compile("\\s*(?:,|;|&|/|\\bfeat\\.?|\\bft\\.?|\\bfeaturing\\b|\\s[xy]\\s|\\sand\\s|\\bcon\\b)\\s*", Pattern.CASE_INSENSITIVE);
    static class Cand { String id, titulo = "", sub = "", tipo = "UGC"; int secs; boolean oficial, mal; double n; }
    static class Pide { String n; Set<String> tipos; List<String> as = new ArrayList<>(); List<Integer> secs = new ArrayList<>(); }

    static String llano(String t) { return Normalizer.normalize((t == null ? "" : t).toLowerCase(Locale.ROOT), Normalizer.Form.NFD).replaceAll("[\u0300-\u036f]", "").replaceAll("[’'´`]", "").replace("&", " and ").replace("$", "s").replaceAll("[^\\p{L}\\p{N}]+", " ").trim(); }
    static Set<String> tipos(String t) { Set<String> o = new LinkedHashSet<>(); t = NEUTRO.matcher(t).replaceAll(" "); for (Map.Entry<String, Pattern> e : TIPOS.entrySet()) if (e.getValue().matcher(t).find()) o.add(e.getKey()); return o; }
    static boolean tiene(String t, String x) { return !x.isEmpty() && (" " + t + " ").contains(" " + x + " "); }
    static String junto(String t) { return t.replace(" ", ""); }

    static Pide pide(String titulo, String artista, int secs) {
        Pide p = new Pide(); String r = ""; Matcher m = PARTE.matcher(titulo); if (m.find()) { p.n = llano(m.group(1)); if (p.n.isEmpty()) p.n = llano(titulo); r = llano(m.group(2)); } else p.n = llano(titulo);
        p.tipos = tipos(r); for (String a : SEPARA.split(artista)) { String x = llano(a); if (!x.isEmpty()) p.as.add(x); } String e = llano(artista); if (!e.isEmpty() && !p.as.contains(e)) p.as.add(e); if (secs > 20) p.secs.add(secs); return p;
    }
    static void nota(Pide p, Cand c) {
        String t = llano(c.titulo), sub = llano(c.sub), todo = t + " " + sub, resto; double n = 0; boolean mal = false;
        if (!p.as.isEmpty()) { boolean da = false; for (String a : p.as) da |= tiene(todo, a) || (a.length() > 3 && junto(todo).contains(junto(a))); if (da) n += 35; else { n -= 50; mal = true; } }
        if (tiene(t, p.n)) { n += 45; int i = (" " + t + " ").lastIndexOf(" " + p.n + " "); resto = (t.substring(0, i) + " " + t.substring(Math.min(t.length(), i + p.n.length()))).trim(); }
        else if (junto(p.n).length() > 3 && junto(t).contains(junto(p.n))) { n += 40; StringBuilder s = new StringBuilder(); for (String x : t.split(" ")) if (!junto(p.n).contains(x)) s.append(' ').append(x); resto = s.toString(); }
        else { List<String> w = Arrays.asList(p.n.split(" ")); double k = 0; for (String x : w) if (tiene(t, x)) k++; k /= w.size(); n += k * 60 - 45; if (k < .6) mal = true; StringBuilder s = new StringBuilder(); for (String x : t.split(" ")) if (!w.contains(x)) s.append(' ').append(x); resto = s.toString().trim(); }
        for (String a : p.as) { String z = " " + resto + " "; int i = z.indexOf(" " + a + " "); if (i >= 0) resto = (z.substring(0, i) + " " + z.substring(i + a.length() + 2)).trim(); }
        boolean atv = c.tipo.equals("ATV"), omv = c.tipo.equals("OMV"); Set<String> tc = tipos(resto), al = atv ? tipos(sub) : new HashSet<>();
        for (String k : tc) if (!p.tipos.contains(k)) { n -= k.equals("acustica") ? 55 : 70; mal = true; }
        for (String k : p.tipos) if (!tc.contains(k) && !al.contains(k)) n -= 45;
        for (String k : al) if (!p.tipos.contains(k) && !tc.contains(k) && !k.equals("remix") && !k.equals("toma")) n -= k.equals("sinvoz") || k.equals("otros") ? 60 : 15;
        int so = 0; for (String x : NEUTRO.matcher(resto).replaceAll(" ").replaceAll("\\b(feat|ft|featuring|con|with)\\b.*$", "").split(" ")) if (x.length() > 1) so++; n -= Math.min(15, 3 * so);
        if (c.tipo.equals("UGC")) for (String k : tipos(sub)) if (!p.tipos.contains(k) && (k.equals("sinvoz") || k.equals("otros") || k.equals("rara"))) n -= 30;
        if (c.secs > 0 && !p.secs.isEmpty()) { int d = 9999; for (int s : p.secs) d = Math.min(d, Math.abs(s - c.secs)); n += d <= 3 ? 25 : d <= 8 ? 15 : d <= 20 ? 0 : d <= 45 ? -15 : -40; if (d > 45 && !omv) mal = true; }
        else if (c.secs > 1200) { n -= 60; mal = true; }
        boolean suyo = c.oficial; for (String x : c.sub.split("•")) suyo |= p.as.contains(llano(x).replaceAll(" (oficial|official|vevo|topic)$", ""));
        c.n = n + (atv ? 25 : omv || suyo ? 10 : 0); c.mal = mal;
    }
    static List<Cand> ordena(Pide p, List<Cand> l) { for (int i = 0; i < l.size(); i++) { nota(p, l.get(i)); l.get(i).n -= Math.min(8, i * .5); } List<Cand> o = new ArrayList<>(l); Collections.sort(o, (a, b) -> Double.compare(b.n, a.n)); return o; }
}
