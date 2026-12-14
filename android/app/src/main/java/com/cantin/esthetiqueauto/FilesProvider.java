package com.cantin.esthetiqueauto;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/**
 * Hands one file at a time to another app (PDF viewer, mail app, calendar, camera) through a content:// link.
 * Not exported: other apps only reach the exact files the app grants them in an intent.
 */
public final class FilesProvider extends ContentProvider {
  private static final String AUTHORITY = "com.cantin.esthetiqueauto.files";

  static Uri uri(File file) {
    return new Uri.Builder().scheme("content").authority(AUTHORITY).path(file.getAbsolutePath()).build();
  }

  @Override
  public boolean onCreate() {
    return true;
  }

  @Override
  public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    File file = new File(uri.getPath());
    if (mode.contains("w")) file.getParentFile().mkdirs(); // the camera writes a new photo
    return ParcelFileDescriptor.open(file, ParcelFileDescriptor.parseMode(mode));
  }

  /** Name and size, so a mail app shows the attachment as "Facture 2026-0001.pdf". */
  @Override
  public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
    File file = new File(uri.getPath());
    MatrixCursor c = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE });
    c.addRow(new Object[] { file.getName(), file.length() });
    return c;
  }

  @Override
  public String getType(Uri uri) {
    return Bridge.mime(new File(uri.getPath()).getName());
  }

  @Override
  public Uri insert(Uri uri, ContentValues values) {
    throw new UnsupportedOperationException();
  }

  @Override
  public int update(Uri uri, ContentValues values, String selection, String[] args) {
    throw new UnsupportedOperationException();
  }

  @Override
  public int delete(Uri uri, String selection, String[] args) {
    throw new UnsupportedOperationException();
  }
}
