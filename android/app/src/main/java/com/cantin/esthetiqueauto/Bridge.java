package com.cantin.esthetiqueauto;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteConstraintException;
import android.database.sqlite.SQLiteCursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteException;
import android.database.sqlite.SQLiteProgram;
import android.database.sqlite.SQLiteStatement;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.print.PdfPrinter;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.MimeTypeMap;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.AccessDeniedException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * What the app's main code (Electron + Node on a computer) needs from the phone: files, SQLite, photos, pickers,
 * opening and sharing files, PDF. Called from JavaScript on one background thread ("CeaNative"), synchronously:
 * the main code it serves is synchronous. Pickers and PDF answer later through window.__ceaResolve.
 */
final class Bridge {
  private static final int PICK = 1;
  private final MainActivity activity;
  private final WebView web;
  private final Map<Integer, SQLiteDatabase> dbs = new HashMap<>();
  private int nextDb = 0;
  private int pickId = -1;
  private boolean pickFolder;
  private File cameraFile;

  Bridge(MainActivity activity, WebView web) {
    this.activity = activity;
    this.web = web;
  }

  // ---- Entry points ----

  @JavascriptInterface
  public String call(String method, String json) {
    try {
      return new JSONObject().put("value", wrap(run(method, new JSONObject(json)))).toString();
    } catch (Throwable e) {
      return failure(e);
    }
  }

  @JavascriptInterface
  public void callAsync(String method, String json, int id) {
    activity.runOnUiThread(() -> {
      try {
        JSONObject a = new JSONObject(json);
        if (method.equals("ui.pick")) pick(a, id);
        else if (method.equals("pdf.print")) print(a.getString("file"), id);
        else throw new IllegalArgumentException("unknown method " + method);
      } catch (Throwable e) {
        resolveRaw(id, failure(e));
      }
    });
  }

  private Object run(String m, JSONObject a) throws Exception {
    switch (m) {
      case "fs.exists": return file(a, "path").exists();
      case "fs.read": {
        byte[] bytes = Files.readAllBytes(file(a, "path").toPath());
        return a.getBoolean("text") ? new String(bytes, StandardCharsets.UTF_8) : b64(bytes);
      }
      case "fs.write": {
        byte[] bytes = a.has("text") ? a.getString("text").getBytes(StandardCharsets.UTF_8) : unb64(a.getString("b64"));
        try (FileOutputStream out = new FileOutputStream(file(a, "path"))) {
          out.write(bytes);
          out.getFD().sync(); // on disk before the caller renames it into place
        }
        return null;
      }
      case "fs.rename":
        Files.move(file(a, "from").toPath(), file(a, "to").toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        return null;
      case "fs.copy":
        Files.copy(file(a, "from").toPath(), file(a, "to").toPath(), StandardCopyOption.REPLACE_EXISTING);
        return null;
      case "fs.rm": {
        File f = file(a, "path");
        if (!f.exists()) {
          if (a.getBoolean("force")) return null;
          throw new NoSuchFileException(f.getPath());
        }
        remove(f, a.getBoolean("recursive"));
        return null;
      }
      case "fs.mkdir": {
        File f = file(a, "path");
        if (a.getBoolean("recursive")) {
          if (!f.isDirectory() && !f.mkdirs()) throw new AccessDeniedException(f.getPath());
        } else Files.createDirectory(f.toPath());
        return null;
      }
      case "fs.readdir": {
        String[] names = file(a, "path").list();
        if (names == null) throw new NoSuchFileException(a.getString("path"));
        return new JSONArray(names);
      }
      case "fs.stat": {
        File f = file(a, "path");
        if (!f.exists()) throw new NoSuchFileException(f.getPath());
        return new JSONObject().put("size", f.length()).put("mtimeMs", f.lastModified()).put("dir", f.isDirectory());
      }
      case "os.info": {
        String name = Settings.Global.getString(activity.getContentResolver(), Settings.Global.DEVICE_NAME);
        return new JSONObject()
          .put("deviceName", name != null ? name : Build.MODEL)
          .put("dataDir", activity.getFilesDir().getPath())
          .put("cacheDir", activity.getCacheDir().getPath())
          .put("resourcesDir", new File(activity.getFilesDir(), "resources").getPath());
      }
      case "hash.sha256": {
        StringBuilder hex = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(unb64(a.getString("b64")))) hex.append(String.format("%02x", b));
        return hex.toString();
      }
      case "db.open": return open(a);
      case "db.close": {
        SQLiteDatabase db = dbs.remove(a.getInt("id"));
        if (db != null) db.close();
        return null;
      }
      case "db.closeAll":
        for (SQLiteDatabase db : dbs.values()) db.close();
        dbs.clear();
        return null;
      case "db.exec": return exec(db(a), a.getString("mode"), a.getString("sql"), a.getJSONArray("params"));
      case "db.begin":
        db(a).beginTransactionNonExclusive();
        return null;
      case "db.commit":
        db(a).setTransactionSuccessful();
        db(a).endTransaction();
        return null;
      case "db.rollback":
        db(a).endTransaction();
        return null;
      case "db.vacuumInto": {
        try (SQLiteStatement st = db(a).compileStatement("VACUUM INTO ?")) {
          st.bindString(1, a.getString("file"));
          st.execute();
        }
        return null;
      }
      case "image.info": return imageInfo(a.getString("path"));
      case "image.jpeg": return b64(jpeg(a.getString("path"), a.getInt("maxEdge"), a.getInt("quality")));
      case "ui.toast":
        activity.runOnUiThread(() -> Toast.makeText(activity, a.optString("text"), Toast.LENGTH_LONG).show());
        return null;
      case "ui.open": {
        File f = file(a, "path");
        Intent view = new Intent(Intent.ACTION_VIEW).setDataAndType(FilesProvider.uri(f), mime(f.getName()));
        return start(view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
      }
      case "ui.view": return start(new Intent(Intent.ACTION_VIEW, Uri.parse(a.getString("url"))));
      case "ui.mail": return start(mail(a));
      default: throw new IllegalArgumentException("unknown method " + m);
    }
  }

  // ---- SQLite (Android's own, on a real file) ----

  private int open(JSONObject a) throws Exception {
    File f = file(a, "file");
    if (a.getBoolean("mustExist") && !f.exists()) throw new SQLiteException("unable to open database file: " + f);
    int flags = (a.getBoolean("readonly") ? SQLiteDatabase.OPEN_READONLY : SQLiteDatabase.OPEN_READWRITE | SQLiteDatabase.CREATE_IF_NECESSARY)
      | SQLiteDatabase.NO_LOCALIZED_COLLATORS; // no android_metadata table added to a file shared with computers
    // Android's default reaction to a damaged file is to DELETE it: here it only reports the error.
    SQLiteDatabase db = SQLiteDatabase.openDatabase(f.getPath(), null, flags, damaged -> {});
    dbs.put(++nextDb, db);
    return nextDb;
  }

  private SQLiteDatabase db(JSONObject a) throws Exception {
    SQLiteDatabase db = dbs.get(a.getInt("id"));
    if (db == null) throw new SQLiteException("database closed");
    return db;
  }

  /** "run": {changes}; "all": {columns, rows} with rows as arrays. Values keep their SQLite type. */
  private static Object exec(SQLiteDatabase db, String mode, String sql, JSONArray params) throws Exception {
    if (mode.equals("run")) {
      try (SQLiteStatement st = db.compileStatement(sql)) {
        bind(st, params);
        return new JSONObject().put("changes", st.executeUpdateDelete()).put("lastInsertRowid", 0);
      }
    }
    try (Cursor c = db.rawQueryWithFactory((d, driver, table, query) -> {
      bind(query, params);
      return new SQLiteCursor(driver, table, query);
    }, sql, null, null)) {
      JSONArray rows = new JSONArray();
      while (c.moveToNext()) {
        JSONArray row = new JSONArray();
        for (int i = 0; i < c.getColumnCount(); i++) {
          switch (c.getType(i)) {
            case Cursor.FIELD_TYPE_NULL: row.put(JSONObject.NULL); break;
            case Cursor.FIELD_TYPE_INTEGER: row.put(c.getLong(i)); break;
            case Cursor.FIELD_TYPE_FLOAT: row.put(c.getDouble(i)); break;
            case Cursor.FIELD_TYPE_BLOB: row.put(new JSONObject().put("$b64", b64(c.getBlob(i)))); break;
            default: row.put(c.getString(i));
          }
        }
        rows.put(row);
      }
      return new JSONObject().put("columns", new JSONArray(c.getColumnNames())).put("rows", rows);
    }
  }

  private static void bind(SQLiteProgram p, JSONArray params) {
    try {
      for (int i = 0; i < params.length(); i++) {
        Object v = params.get(i);
        int at = i + 1;
        if (v == JSONObject.NULL) p.bindNull(at);
        else if (v instanceof Boolean) p.bindLong(at, (Boolean) v ? 1 : 0);
        else if (v instanceof Integer || v instanceof Long) p.bindLong(at, ((Number) v).longValue());
        else if (v instanceof Number) p.bindDouble(at, ((Number) v).doubleValue());
        else if (v instanceof JSONObject) p.bindBlob(at, unb64(((JSONObject) v).getString("$b64")));
        else p.bindString(at, v.toString());
      }
    } catch (org.json.JSONException e) {
      throw new IllegalArgumentException(e);
    }
  }

  // ---- Photos: decoded at a reduced size, turned the way the camera held them ----

  private static int rotation(String path) {
    try {
      switch (new ExifInterface(path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
        case ExifInterface.ORIENTATION_ROTATE_90: return 90;
        case ExifInterface.ORIENTATION_ROTATE_180: return 180;
        case ExifInterface.ORIENTATION_ROTATE_270: return 270;
        default: return 0;
      }
    } catch (IOException e) {
      return 0; // no readable orientation: keep the picture as stored
    }
  }

  private static JSONObject imageInfo(String path) throws Exception {
    BitmapFactory.Options o = new BitmapFactory.Options();
    o.inJustDecodeBounds = true;
    BitmapFactory.decodeFile(path, o);
    int w = Math.max(o.outWidth, 0), h = Math.max(o.outHeight, 0);
    boolean turned = rotation(path) % 180 != 0;
    return new JSONObject().put("width", turned ? h : w).put("height", turned ? w : h);
  }

  private static byte[] jpeg(String path, int maxEdge, int quality) throws IOException {
    BitmapFactory.Options o = new BitmapFactory.Options();
    o.inJustDecodeBounds = true;
    BitmapFactory.decodeFile(path, o);
    int edge = Math.max(o.outWidth, o.outHeight);
    o.inJustDecodeBounds = false;
    o.inSampleSize = 1;
    while (edge / (o.inSampleSize * 2) >= maxEdge) o.inSampleSize *= 2; // a 200 MP photo never decodes in full
    Bitmap bitmap = BitmapFactory.decodeFile(path, o);
    if (bitmap == null) throw new IOException("unreadable image " + path);
    float scale = Math.min(1f, (float) maxEdge / Math.max(bitmap.getWidth(), bitmap.getHeight()));
    Matrix m = new Matrix();
    m.postScale(scale, scale);
    m.postRotate(rotation(path));
    Bitmap out = Bitmap.createBitmap(bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), m, true);
    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
    out.compress(Bitmap.CompressFormat.JPEG, quality, bytes);
    return bytes.toByteArray();
  }

  // ---- Opening and sharing ----

  private boolean start(Intent intent) {
    try {
      activity.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
      return true;
    } catch (ActivityNotFoundException e) {
      return false;
    }
  }

  /** Sending an invoice: one email (any mail app), with the customer, subject, message and the PDF attached. */
  private static Intent mail(JSONObject a) throws Exception {
    String[] to = { a.getString("to") };
    Intent send;
    if (a.isNull("file")) send = new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:"));
    else {
      Uri pdf = FilesProvider.uri(new File(a.getString("file")));
      send = new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, pdf);
      send.setClipData(ClipData.newRawUri("", pdf));
      send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }
    send.putExtra(Intent.EXTRA_EMAIL, to).putExtra(Intent.EXTRA_SUBJECT, a.getString("subject")).putExtra(Intent.EXTRA_TEXT, a.getString("body"));
    return Intent.createChooser(send, null);
  }

  // ---- Pickers (answer later) ----

  boolean isPicking() {
    return pickId != -1;
  }

  private void pick(JSONObject a, int id) throws Exception {
    pickFolder = a.getBoolean("folder");
    if (pickFolder) {
      if (!Environment.isExternalStorageManager()) {
        // The sync and backup folders are shared with Syncthing: the app needs "all files access" to use them.
        activity.startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + activity.getPackageName())));
        resolve(id, new JSONObject().put("error", "needs-access"));
        return;
      }
      pickId = id;
      activity.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), PICK);
      return;
    }
    List<String> mimes = new ArrayList<>();
    JSONArray ext = a.getJSONArray("extensions");
    for (int i = 0; i < ext.length(); i++) mimes.add(mime("x." + ext.getString(i)));
    boolean images = mimes.stream().allMatch(t -> t.startsWith("image/"));
    Intent get = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
      .setType(images ? "image/*" : "*/*")
      .putExtra(Intent.EXTRA_MIME_TYPES, mimes.toArray(new String[0]))
      .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, a.getBoolean("multiple"));
    Intent chooser = Intent.createChooser(get, null);
    cameraFile = null;
    if (mimes.contains("image/jpeg")) {
      // Also offer the camera: a photo taken now lands in the app's cache, then is stored like a picked one.
      cameraFile = new File(activity.getCacheDir(), "picked/photo-" + System.currentTimeMillis() + ".jpg");
      cameraFile.getParentFile().mkdirs();
      Uri out = FilesProvider.uri(cameraFile);
      Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, out)
        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
      camera.setClipData(ClipData.newRawUri("", out));
      chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { camera });
    }
    pickId = id;
    activity.startActivityForResult(chooser, PICK);
  }

  void onPicked(int result, Intent data) {
    int id = pickId;
    pickId = -1;
    if (id == -1) return;
    try {
      if (result != Activity.RESULT_OK) resolve(id, null);
      else if (pickFolder) resolve(id, folderPath(data.getData()));
      else resolve(id, pickedFiles(data));
    } catch (Throwable e) {
      resolveRaw(id, failure(e));
    }
  }

  /** A folder of the phone's own storage as a path; anything else (an online drive) is refused. */
  private static Object folderPath(Uri tree) throws Exception {
    String doc = tree == null ? "" : DocumentsContract.getTreeDocumentId(tree);
    int colon = doc.indexOf(':');
    if (tree == null || !"com.android.externalstorage.documents".equals(tree.getAuthority()) || colon < 0)
      return new JSONObject().put("error", "not-local");
    String volume = doc.substring(0, colon), rel = doc.substring(colon + 1);
    File base = volume.equals("primary") ? Environment.getExternalStorageDirectory() : new File("/storage/" + volume);
    return new JSONArray().put(new File(base, rel).getPath());
  }

  /** Picked documents are copied to the cache under their own name; the main code then stores them. */
  private JSONArray pickedFiles(Intent data) throws Exception {
    JSONArray paths = new JSONArray();
    List<Uri> uris = new ArrayList<>();
    if (data != null && data.getClipData() != null)
      for (int i = 0; i < data.getClipData().getItemCount(); i++) uris.add(data.getClipData().getItemAt(i).getUri());
    else if (data != null && data.getData() != null) uris.add(data.getData());
    if (uris.isEmpty() && cameraFile != null && cameraFile.length() > 0) return paths.put(cameraFile.getPath());
    File dir = new File(activity.getCacheDir(), "picked/" + System.currentTimeMillis());
    dir.mkdirs();
    for (Uri uri : uris) {
      File f = new File(dir, displayName(uri));
      try (InputStream in = activity.getContentResolver().openInputStream(uri)) {
        if (in == null) throw new FileNotFoundException(uri.toString());
        Files.copy(in, f.toPath(), StandardCopyOption.REPLACE_EXISTING);
      }
      paths.put(f.getPath());
    }
    return paths;
  }

  private String displayName(Uri uri) {
    String name = null;
    try (Cursor c = activity.getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
      if (c != null && c.moveToFirst()) name = c.getString(0);
    }
    if (name == null || name.isEmpty()) name = "fichier";
    name = name.replace('/', '-');
    if (name.indexOf('.') < 0) {
      String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(activity.getContentResolver().getType(uri));
      if (ext != null) name += "." + ext;
    }
    return name;
  }

  // ---- PDF: the same HTML as on a computer, printed by the WebView ----

  private void print(String htmlFile, int id) throws IOException {
    String html = new String(Files.readAllBytes(new File(htmlFile).toPath()), StandardCharsets.UTF_8);
    WebView page = new WebView(activity);
    page.getSettings().setJavaScriptEnabled(false); // static page, like on a computer
    page.setWebViewClient(new WebViewClient() {
      private boolean started;

      @Override
      public void onPageFinished(WebView view, String url) {
        if (started) return;
        started = true;
        File out = new File(activity.getCacheDir(), "print-" + System.currentTimeMillis() + ".pdf");
        try {
          PdfPrinter.print(view.createPrintDocumentAdapter("document"), out, error -> {
            try {
              if (error != null) throw new IOException(error);
              resolve(id, new JSONObject().put("b64", b64(Files.readAllBytes(out.toPath()))));
            } catch (Exception e) {
              resolveRaw(id, failure(e));
            } finally {
              out.delete();
              view.destroy();
            }
          });
        } catch (LinkageError e) {
          // This Android version refuses direct PDF writing: open its print screen ("Save as PDF") instead.
          PrintManager pm = (PrintManager) activity.getSystemService(Activity.PRINT_SERVICE);
          pm.print("Cantin Esthétique Auto", view.createPrintDocumentAdapter("document"),
            new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.NA_LETTER).build());
          try {
            resolve(id, new JSONObject().put("error", "print-dialog"));
          } catch (org.json.JSONException j) {
            resolveRaw(id, failure(j));
          }
        }
      }
    });
    page.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
  }

  // ---- Helpers ----

  private void resolve(int id, Object value) {
    try {
      resolveRaw(id, new JSONObject().put("value", wrap(value)).toString());
    } catch (org.json.JSONException e) {
      resolveRaw(id, failure(e));
    }
  }

  private void resolveRaw(int id, String json) {
    activity.runOnUiThread(() -> web.evaluateJavascript("window.__ceaResolve(" + id + "," + JSONObject.quote(json) + ")", null));
  }

  private static Object wrap(Object v) {
    return v == null ? JSONObject.NULL : v;
  }

  /** Errors keep Node's codes (ENOENT, EACCES, ENOSPC…): the main code turns them into French messages. */
  private static String failure(Throwable e) {
    String message = String.valueOf(e.getMessage());
    String code = null;
    if (e instanceof NoSuchFileException || (e instanceof FileNotFoundException && !message.contains("EACCES"))) code = "ENOENT";
    else if (e instanceof AccessDeniedException || e instanceof SecurityException || message.contains("EACCES")) code = "EACCES";
    else if (e instanceof FileAlreadyExistsException) code = "EEXIST";
    else if (message.contains("ENOSPC") || message.contains("No space left")) code = "ENOSPC";
    else if (e instanceof SQLiteConstraintException) code = "SQLITE_CONSTRAINT";
    try {
      return new JSONObject().put("error", message).put("code", code == null ? JSONObject.NULL : code)
        .put("sqlite", e instanceof SQLiteException).toString();
    } catch (org.json.JSONException j) {
      return "{\"error\":\"bridge\"}";
    }
  }

  private static File file(JSONObject a, String key) throws org.json.JSONException {
    return new File(a.getString(key));
  }

  private static void remove(File f, boolean recursive) throws IOException {
    File[] children = f.listFiles();
    if (children != null && recursive) for (File c : children) remove(c, true);
    Files.delete(f.toPath());
  }

  static String mime(String name) {
    String ext = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
    switch (ext) {
      case "js": return "text/javascript";
      case "css": return "text/css";
      case "html": return "text/html";
      case "svg": return "image/svg+xml";
      case "json": return "application/json";
      case "ics": return "text/calendar";
      case "csv": return "text/csv";
      case "heic": return "image/heic";
      default: {
        String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        return m != null ? m : "application/octet-stream";
      }
    }
  }

  private static String b64(byte[] bytes) {
    return Base64.encodeToString(bytes, Base64.NO_WRAP);
  }

  private static byte[] unb64(String s) {
    return Base64.decode(s, Base64.DEFAULT);
  }
}
