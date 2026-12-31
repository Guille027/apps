package com.gille.surcolocal;
import android.app.*; import android.content.*; import android.content.pm.PackageInfo; import android.graphics.*; import android.net.Uri; import android.os.*; import android.text.InputType; import android.util.Base64; import android.view.*; import android.webkit.*; import android.widget.*;
import java.io.*; import java.net.*; import java.nio.charset.StandardCharsets; import java.security.MessageDigest;
public class Principal extends Activity {
    // huella SHA-256 del código de acceso; vacía = no se pide
    static final String HUELLA = "";
    static Principal yo; static Servidor srv; Web web; ValueCallback<Uri[]> elige;
    /** La página no se duerme al apagar la pantalla: la música y el salto de canción siguen */
    static class Web extends WebView { Web(Context c) { super(c); } @Override protected void onWindowVisibilityChanged(int v) { super.onWindowVisibilityChanged(View.VISIBLE); } }
    static void mando(String a, double t) { Musica.H.post(() -> { if (yo != null && yo.web != null) yo.web.evaluateJavascript("window.__mando&&__mando('" + a + "'," + t + ")", null); }); }
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); yo = this;
        String yt = getIntent().getStringExtra("yt"); if (yt != null && (getApplicationInfo().flags & 2) != 0) Yt.BASE = Yt.MUSIC = yt;   // solo en la de pruebas
        if (HUELLA.isEmpty() || getPreferences(0).getBoolean("ok", false)) abre(); else pideCodigo();
    }
    void pideCodigo() {
        EditText e = new EditText(this); e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS); e.setHint("Código de acceso"); FrameLayout f = new FrameLayout(this); int m = (int) (22 * getResources().getDisplayMetrics().density); f.setPadding(m, m / 2, m, 0); f.addView(e);
        AlertDialog d = new AlertDialog.Builder(this).setTitle("Surco").setMessage("Escribe el código para entrar. Solo se pide una vez.").setView(f).setCancelable(false).setPositiveButton("Entrar", null).create(); d.show();
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> { if (HUELLA.equals(huella(e.getText().toString().trim()))) { getPreferences(0).edit().putBoolean("ok", true).apply(); d.dismiss(); abre(); } else e.setError("Código incorrecto"); });
    }
    static String huella(String s) { try { StringBuilder o = new StringBuilder(); for (byte x : MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))) o.append(String.format("%02x", x)); return o.toString(); } catch (Exception e) { return ""; } }
    void abre() {
        if (srv == null) { AssetManagerArchivos a = new AssetManagerArchivos(getApplicationContext()); try { srv = new Servidor(a); } catch (IOException e) { new AlertDialog.Builder(this).setTitle("Surco no puede arrancar").setMessage("Reinicia el móvil y vuelve a probar.\n\n" + e.getMessage()).setPositiveButton("Cerrar", (d, w) -> finish()).setCancelable(false).show(); return; } }
        PackageInfo wv = WebView.getCurrentWebViewPackage(); try { if (wv != null && Integer.parseInt(wv.versionName.split("\\.")[0]) < 119) Toast.makeText(this, "Actualiza «Android System WebView» en Play Store para que Surco se vea bien", Toast.LENGTH_LONG).show(); } catch (NumberFormatException e) { /* da igual */ }
        web = new Web(this); web.setBackgroundColor(0xff16100e); web.setOverScrollMode(View.OVER_SCROLL_NEVER); web.setHorizontalScrollBarEnabled(false); web.setVerticalScrollBarEnabled(false); web.setHapticFeedbackEnabled(false); web.setOnLongClickListener(v -> { WebView.HitTestResult h = web.getHitTestResult(); return h == null || h.getType() != WebView.HitTestResult.EDIT_TEXT_TYPE; });
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setDatabaseEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); s.setSupportZoom(false); s.setTextZoom(100); s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false); web.addJavascriptInterface(new Puente(), "SurcoN");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { Uri u = r.getUrl(); if ("127.0.0.1".equals(u.getHost())) return false; try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (RuntimeException e) { /* sin navegador */ } return true; }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { Musica.suena = false; if (v == web) { ((ViewGroup) v.getParent()).removeView(v); v.destroy(); web = null; abre(); } return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (elige != null) elige.onReceiveValue(null); elige = cb; Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                String[] t = p.getAcceptTypes(); if (t != null && t.length == 1 && t[0].startsWith("image/")) i.setType("image/*"); try { startActivityForResult(i, 7); } catch (ActivityNotFoundException e) { elige = null; return false; } return true;
            }
            @Override public void onPermissionRequest(PermissionRequest p) {
                boolean mic = false; for (String r : p.getResources()) mic |= PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r); if (!mic || !"127.0.0.1".equals(p.getOrigin().getHost())) { p.deny(); return; }
                if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED) p.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                else { if (micro != null) micro.deny(); micro = p; requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, 9); }
            }
            @Override public boolean onConsoleMessage(ConsoleMessage m) { android.util.Log.i("SurcoWeb", m.message() + " " + m.sourceId() + ":" + m.lineNumber()); return true; }
        });
        if ((getApplicationInfo().flags & 2) != 0) WebView.setWebContentsDebuggingEnabled(true);
        setContentView(web); web.loadUrl("http://127.0.0.1:" + Servidor.PUERTO + "/");
    }
    static class AssetManagerArchivos implements Servidor.Archivos { final Context c; AssetManagerArchivos(Context c) { this.c = c; } @Override public InputStream abre(String r) throws IOException { return c.getAssets().open(r); } }
    @Override protected void onActivityResult(int q, int r, Intent d) {
        if (q != 7 || elige == null) return; Uri[] u = null;
        if (r == RESULT_OK && d != null) { ClipData c = d.getClipData(); if (c != null) { u = new Uri[c.getItemCount()]; for (int i = 0; i < u.length; i++) u[i] = c.getItemAt(i).getUri(); } else if (d.getData() != null) u = new Uri[]{d.getData()}; }
        elige.onReceiveValue(u); elige = null;
    }
    PermissionRequest micro;
    @Override public void onRequestPermissionsResult(int q, String[] p, int[] r) { if (q != 9 || micro == null) return; PermissionRequest m = micro; micro = null; if (r.length > 0 && r[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) m.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); else m.deny(); }
    @Override public void onBackPressed() { if (web != null && web.canGoBack()) web.goBack(); else moveTaskToBack(true); }
    @Override protected void onDestroy() { if (yo == this) yo = null; if (web != null) { web.destroy(); web = null; } stopService(new Intent(this, Musica.class)); super.onDestroy(); }

    class Puente {
        @JavascriptInterface public void meta(String t, String a, String d, String f) {
            Musica.H.post(() -> { Musica.titulo = t; Musica.artista = a; Musica.disco = d; Musica.foto = f; if (!f.equals(Musica.imgDe)) Musica.img = null; Musica.pos = 0; Musica.dur = 0; Musica.cuando = SystemClock.elapsedRealtime(); Musica.cambia(Principal.this); });
            if (!f.equals(Musica.imgDe)) Yt.HILOS.execute(() -> { try { Bitmap b; if (f.startsWith("http://127.0.0.1")) b = BitmapFactory.decodeStream(getAssets().open("icon-512.png")); else { HttpURLConnection c = Yt.con(f, Yt.WEB, 10000); byte[] x = Yt.lee(c.getInputStream()); b = BitmapFactory.decodeByteArray(x, 0, x.length); } Bitmap z = b; Musica.H.post(() -> { if (f.equals(Musica.foto)) { Musica.img = z; Musica.imgDe = f; Musica.cambia(Principal.this); } }); } catch (Exception e) { /* sin foto */ } });
        }
        @JavascriptInterface public void estado(boolean s) { Musica.H.post(() -> { if (Musica.suena == s && Musica.yo != null) return; long n = SystemClock.elapsedRealtime(); if (Musica.suena) Musica.pos += n - Musica.cuando; Musica.cuando = n; Musica.suena = s; Musica.cambia(Principal.this); }); }
        @JavascriptInterface public void pos(double d, double p) { Musica.H.post(() -> { long du = (long) (d * 1000), po = (long) (p * 1000), n = SystemClock.elapsedRealtime(), va = Musica.pos + (Musica.suena ? n - Musica.cuando : 0); if (du == Musica.dur && Math.abs(va - po) < 1500) return; Musica.dur = du; Musica.pos = po; Musica.cuando = n; Musica.cambia(Principal.this); }); }
        @JavascriptInterface public void comparte(String t) { Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t); startActivity(Intent.createChooser(i, null)); }
        @JavascriptInterface public void archivo(String n, String m, String b) {
            try { String f = n.replaceAll("[^\\p{L}\\p{N} ._-]", "_"); try (OutputStream o = new FileOutputStream(new File(Archivos.carpeta(Principal.this), f))) { o.write(Base64.decode(b, Base64.DEFAULT)); }
                Uri u = new Uri.Builder().scheme("content").authority("com.gille.surcolocal.archivos").appendPath(f).build(); Intent i = new Intent(Intent.ACTION_SEND).setType(m).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); i.setClipData(ClipData.newRawUri("", u)); startActivity(Intent.createChooser(i, null));
            } catch (IOException e) { Musica.H.post(() -> Toast.makeText(Principal.this, "No se ha podido compartir", Toast.LENGTH_SHORT).show()); }
        }
    }
}
