package com.gille.surcolocal;
import android.content.*; import android.database.*; import android.net.Uri; import android.os.ParcelFileDescriptor; import android.provider.OpenableColumns;
import java.io.*;
/** Para compartir la copia de los datos o una imagen */
public class Archivos extends ContentProvider {
    static File carpeta(Context c) { File d = new File(c.getCacheDir(), "compartir"); d.mkdirs(); return d; }
    File de(Uri u) throws FileNotFoundException { String n = u.getLastPathSegment(); if (n == null || n.contains("/") || n.startsWith(".")) throw new FileNotFoundException(); return new File(carpeta(getContext()), n); }
    @Override public boolean onCreate() { return true; }
    @Override public ParcelFileDescriptor openFile(Uri u, String m) throws FileNotFoundException { return ParcelFileDescriptor.open(de(u), ParcelFileDescriptor.MODE_READ_ONLY); }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { try { File f = de(u); MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}); c.addRow(new Object[]{f.getName(), f.length()}); return c; } catch (IOException e) { return null; } }
    @Override public String getType(Uri u) { String n = String.valueOf(u.getLastPathSegment()); return n.endsWith(".png") ? "image/png" : n.endsWith(".jpg") ? "image/jpeg" : n.endsWith(".json") ? "application/json" : "application/octet-stream"; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
