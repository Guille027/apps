package com.gille.surcolocal;
import android.app.*; import android.content.*; import android.content.pm.ServiceInfo; import android.graphics.*; import android.media.*; import android.media.session.*; import android.net.wifi.WifiManager; import android.os.*;
/** Mantiene la música viva con la pantalla apagada y pone los mandos en la pantalla de bloqueo */
public class Musica extends Service {
    static Musica yo; static String titulo = "", artista = "", disco = "", foto = ""; static boolean suena; static long dur, pos, cuando; static Bitmap img; static String imgDe;
    static final Handler H = new Handler(Looper.getMainLooper());
    MediaSession ms; PowerManager.WakeLock wl; WifiManager.WifiLock wf;
    final Runnable descansa = () -> { stopForeground(STOP_FOREGROUND_DETACH); };
    final BroadcastReceiver cascos = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { if (suena) Principal.mando("pause", 0); } };
    @Override public IBinder onBind(Intent i) { return null; }
    @Override public void onCreate() {
        yo = this; NotificationManager nm = getSystemService(NotificationManager.class); NotificationChannel ch = new NotificationChannel("m", "Música", NotificationManager.IMPORTANCE_LOW); ch.setShowBadge(false); nm.createNotificationChannel(ch);
        ms = new MediaSession(this, "Surco"); ms.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { Principal.mando("play", 0); } @Override public void onPause() { Principal.mando("pause", 0); }
            @Override public void onSkipToNext() { Principal.mando("nexttrack", 0); } @Override public void onSkipToPrevious() { Principal.mando("previoustrack", 0); }
            @Override public void onSeekTo(long p) { Principal.mando("seekto", p / 1000.0); } @Override public void onStop() { Principal.mando("pause", 0); }
        }, H); ms.setActive(true);
        wl = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "surco:musica"); wl.setReferenceCounted(false);
        wf = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "surco"); wf.setReferenceCounted(false);
        registerReceiver(cascos, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
    }
    @Override public int onStartCommand(Intent i, int f, int id) { String a = i == null ? null : i.getAction(); pinta(true); if (a != null) Principal.mando(a, 0); return START_NOT_STICKY; }
    PendingIntent boton(String a, int n) { return PendingIntent.getForegroundService(this, n, new Intent(this, Musica.class).setAction(a), PendingIntent.FLAG_IMMUTABLE); }
    void pinta(boolean arriba) {
        MediaMetadata.Builder m = new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, titulo).putString(MediaMetadata.METADATA_KEY_ARTIST, artista).putString(MediaMetadata.METADATA_KEY_ALBUM, disco).putLong(MediaMetadata.METADATA_KEY_DURATION, dur);
        if (img != null) m.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, img); ms.setMetadata(m.build());
        ms.setPlaybackState(new PlaybackState.Builder().setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO).setState(suena ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, pos, suena ? 1f : 0f, cuando).build());
        Notification n = new Notification.Builder(this, "m").setSmallIcon(R.drawable.disco).setLargeIcon(img).setContentTitle(titulo.isEmpty() ? "Surco" : titulo).setContentText(artista).setShowWhen(false).setVisibility(Notification.VISIBILITY_PUBLIC).setOngoing(suena)
            .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, Principal.class), PendingIntent.FLAG_IMMUTABLE))
            .addAction(new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, R.drawable.ant), "Anterior", boton("previoustrack", 1)).build())
            .addAction(new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, suena ? R.drawable.pausa : R.drawable.play), suena ? "Pausar" : "Reproducir", boton(suena ? "pause" : "play", suena ? 2 : 3)).build())
            .addAction(new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, R.drawable.sig), "Siguiente", boton("nexttrack", 4)).build())
            .setStyle(new Notification.MediaStyle().setMediaSession(ms.getSessionToken()).setShowActionsInCompactView(0, 1, 2)).build();
        H.removeCallbacks(descansa);
        try { if (arriba || suena) { if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK); else startForeground(1, n); } else getSystemService(NotificationManager.class).notify(1, n); } catch (RuntimeException e) { android.util.Log.w("Surco", e); }
        if (suena) { wl.acquire(4 * 3600000L); wf.acquire(); } else { if (wl.isHeld()) wl.release(); if (wf.isHeld()) wf.release(); H.postDelayed(descansa, 15 * 60000); }
    }
    static void cambia(Context c) { if (yo != null) yo.pinta(false); else if (suena) try { c.startForegroundService(new Intent(c, Musica.class)); } catch (RuntimeException e) { android.util.Log.w("Surco", e); } }
    @Override public void onTaskRemoved(Intent i) { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); }
    @Override public void onDestroy() { yo = null; H.removeCallbacks(descansa); unregisterReceiver(cascos); ms.release(); if (wl.isHeld()) wl.release(); if (wf.isHeld()) wf.release(); getSystemService(NotificationManager.class).cancel(1); }
}
