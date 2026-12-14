package com.cantin.esthetiqueauto;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * One full-screen WebView running the app's page (out/android/web, from the APK) under a private https origin.
 * Nothing is ever loaded from the network.
 */
public class MainActivity extends Activity {
  static final String HOST = "appassets.androidplatform.net";
  private static final Pattern ATTACHMENT = Pattern.compile("^/cea-file/attachments/([a-f0-9]{64}\\.(jpg|png|pdf))$");

  private WebView web;
  private Bridge bridge;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    requestWindowFeature(Window.FEATURE_NO_TITLE);
    copyAssets("migrations", new File(getFilesDir(), "resources/migrations"));

    boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    FrameLayout root = new FrameLayout(this);
    root.setBackgroundColor(night ? 0xFF0B1020 : 0xFFEAF0F8); // the wallpaper's base colour, behind the status bar
    web = new WebView(this);
    root.addView(web);
    // Edge to edge: keep the page clear of the status bar, the camera hole, the gesture bar and the keyboard.
    root.setOnApplyWindowInsetsListener((v, insets) -> {
      Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
      v.setPadding(i.left, i.top, i.right, i.bottom);
      return WindowInsets.CONSUMED;
    });
    setContentView(root);
    getWindow().setDecorFitsSystemWindows(false);
    if (Build.VERSION.SDK_INT < 35) {
      getWindow().setStatusBarColor(0);
      getWindow().setNavigationBarColor(0);
    }
    WindowInsetsController bars = getWindow().getInsetsController();
    int dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
    if (bars != null) bars.setSystemBarsAppearance(night ? 0 : dark, dark);

    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
    bridge = new Bridge(this, web);
    web.addJavascriptInterface(bridge, "CeaNative");
    web.setWebViewClient(new WebViewClient() {
      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        return serve(request.getUrl());
      }

      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return true; // never leave the app's page
      }
    });
    web.loadUrl("https://" + HOST + "/index.html");

    if (Build.VERSION.SDK_INT >= 33)
      getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
  }

  /** The page, its scripts and styles from the APK; attachments from the data folder; nothing else. */
  private WebResourceResponse serve(Uri url) {
    String path = url.getPath() == null ? "/" : url.getPath();
    try {
      if (!"https".equals(url.getScheme()) || !HOST.equals(url.getHost())) return notFound();
      java.util.regex.Matcher m = ATTACHMENT.matcher(path);
      if (m.matches()) {
        File file = new File(getFilesDir(), "attachments/" + m.group(1));
        return file.exists() ? ok(Bridge.mime(file.getName()), new FileInputStream(file)) : notFound();
      }
      if (path.equals("/")) path = "/index.html";
      if (path.contains("..")) return notFound();
      return ok(Bridge.mime(path), getAssets().open("web" + path));
    } catch (IOException e) {
      return notFound();
    }
  }

  private static WebResourceResponse ok(String mime, InputStream body) {
    return new WebResourceResponse(mime, "utf-8", 200, "OK", Map.of(), body);
  }

  private static WebResourceResponse notFound() {
    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(), new ByteArrayInputStream(new byte[0]));
  }

  /** Migrations travel in the APK; the main code reads them as files (fresh copy at each launch, they never change). */
  private void copyAssets(String from, File to) {
    try {
      String[] children = getAssets().list(from);
      if (children == null || children.length == 0) {
        to.getParentFile().mkdirs();
        try (InputStream in = getAssets().open(from); OutputStream out = Files.newOutputStream(to.toPath())) {
          in.transferTo(out);
        }
        return;
      }
      for (String child : children) copyAssets(from + "/" + child, new File(to, child));
    } catch (IOException e) {
      throw new IllegalStateException("APK incomplete: " + from, e);
    }
  }

  /** Going to the background = closing on a computer: push to the sync folder. Not while a picker is open. */
  @Override
  protected void onPause() {
    super.onPause();
    if (!bridge.isPicking()) js("window.__ceaLifecycle&&__ceaLifecycle('background')");
  }

  @Override
  protected void onResume() {
    super.onResume();
    if (!bridge.isPicking()) js("window.__ceaLifecycle&&__ceaLifecycle('foreground')");
  }

  @Override
  protected void onActivityResult(int request, int result, Intent data) {
    super.onActivityResult(request, result, data);
    bridge.onPicked(result, data);
  }

  /** Back gesture: previous screen of the app; on the first one, the app goes to the background (it does not close). */
  private void back() {
    if (web.canGoBack()) web.goBack();
    else moveTaskToBack(true);
  }

  @Override
  @SuppressWarnings("deprecation")
  public void onBackPressed() {
    back(); // Android 11 and 12 (newer versions use the callback above)
  }

  void js(String code) {
    runOnUiThread(() -> web.evaluateJavascript(code, null));
  }
}
