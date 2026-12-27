package com.gvixr.fightfinder;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.graphics.drawable.Animatable;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.GeolocationPermissions;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.content.Intent;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;

public class MainActivity extends Activity {
  private static final String TAG = "FightFinder";
  private static final long LOAD_TIMEOUT_MS = 20000L;
  private static final int APP_BACKGROUND = 0xFFB91D12;
  private static final int APP_BACKGROUND_DARK = 0xFF2A0D10;
  private static final long LOADING_MIN_MS = 1600L;
  private static final long RENDER_CHECK_MS = 8000L;
  /** Reserved by Google for in-app assets; never resolves to a real server. */
  private static final String APP_HOST = "appassets.androidplatform.net";

  private static final int REQUEST_PHOTO = 1;
  private static final int REQUEST_LOCATION = 2;

  private ValueCallback<Uri[]> photoCallback;
  private GeolocationPermissions.Callback locationCallback;
  private String locationOrigin;
  private Updater updater;
  private WebView web;
  private ProgressBar progress;
  private TextView errorText;
  private View errorView;
  private View loadingView;
  private String currentUrl;
  private boolean loadingDone = true;
  private long loadingSince;
  private final Runnable hideLoading = () -> showLoading(false);
  private final Handler mainHandler = new Handler(Looper.getMainLooper());
  private final Runnable loadTimeout = () -> {
    if (!loadingDone) showError("Taking too long to load. Check your connection and tap Retry.");
  };

  /** Catches a page that loaded but rendered nothing (e.g. a script failure). */
  private final Runnable renderCheck = () -> web.evaluateJavascript(
      "(function(){var r=document.getElementById('root');return !!(r&&r.childElementCount);})()",
      rendered -> {
        if ("true".equals(rendered)) {
          showLoading(false);
        } else if (loadingDone) {
          showError("The app could not be displayed. Update Android System WebView, then tap Retry.");
        }
      });

  private final class Shell {
    @android.webkit.JavascriptInterface
    public String version() {
      return BuildConfig.VERSION_NAME;
    }

    @android.webkit.JavascriptInterface
    public void update(String url, String sha256) {
      updater.start(url, sha256);
    }

    /** The first screen is on display. Lets a full round of the animation play out. */
    @android.webkit.JavascriptInterface
    public void ready() {
      runOnUiThread(() -> mainHandler.postDelayed(hideLoading, Math.max(0, loadingSince + LOADING_MIN_MS - SystemClock.uptimeMillis())));
    }

    @android.webkit.JavascriptInterface
    public void setDark(boolean dark) {
      runOnUiThread(() -> {
        int color = dark ? APP_BACKGROUND_DARK : APP_BACKGROUND;
        web.setBackgroundColor(color);
        findViewById(android.R.id.content).setBackgroundColor(color);
        getWindow().setStatusBarColor(color);
        getWindow().setNavigationBarColor(color);
      });
    }
  }

  private void onUpdate(String state, int percent, String message) {
    String detail = "{state:" + JSONObject.quote(state) + ",percent:" + percent + ",message:" + JSONObject.quote(message) + "}";
    runOnUiThread(() -> web.evaluateJavascript("window.dispatchEvent(new CustomEvent('ff-update',{detail:" + detail + "}))", null));
  }

  @Override
  protected void onDestroy() {
    updater.close();
    mainHandler.removeCallbacksAndMessages(null);
    super.onDestroy();
  }

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    setContentView(R.layout.activity_main);

    applyInsets();

    web = findViewById(R.id.webview);
    updater = new Updater(this, this::onUpdate);
    progress = findViewById(R.id.progress);
    errorView = findViewById(R.id.error_view);
    errorText = findViewById(R.id.error_text);
    loadingView = findViewById(R.id.loading_view);
    ((Button) findViewById(R.id.retry_button)).setOnClickListener(v -> retry());

    web.setBackgroundColor(APP_BACKGROUND);
    // Only the bundled UI loads in this WebView (other links open in the browser).
    web.addJavascriptInterface(new Shell(), "AndroidShell");
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) settings.setSafeBrowsingEnabled(true);
    settings.setJavaScriptCanOpenWindowsAutomatically(false);
    settings.setSupportMultipleWindows(false);
    settings.setLoadsImagesAutomatically(true);

    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public void onProgressChanged(WebView view, int newProgress) {
        progress.setProgress(newProgress);
      }

      @Override
      public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        if (photoCallback != null) photoCallback.onReceiveValue(null);
        photoCallback = callback;
        try {
          startActivityForResult(params.createIntent(), REQUEST_PHOTO);
          return true;
        } catch (ActivityNotFoundException e) {
          photoCallback = null;
          return false;
        }
      }

      @Override
      public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
        if (!APP_HOST.equals(Uri.parse(origin).getHost())) {
          callback.invoke(origin, false, false);
        } else if (hasLocationPermission()) {
          callback.invoke(origin, true, false);
        } else {
          locationCallback = callback;
          locationOrigin = origin;
          requestPermissions(new String[] {Manifest.permission.ACCESS_COARSE_LOCATION}, REQUEST_LOCATION);
        }
      }
    });

    web.setWebViewClient(new WebViewClient() {
      @Override
      public void onPageStarted(WebView view, String url, Bitmap favicon) {
        currentUrl = url;
        loadingDone = false;
        showLoading(true);
        errorView.setVisibility(View.GONE);
        progress.setVisibility(View.VISIBLE);
        progress.setProgress(0);
        mainHandler.removeCallbacks(loadTimeout);
        mainHandler.postDelayed(loadTimeout, LOAD_TIMEOUT_MS);
      }

      @Override
      public void onPageFinished(WebView view, String url) {
        // The loading screen stays until the UI calls ready(): the page is still blank here.
        loadingDone = true;
        mainHandler.removeCallbacks(loadTimeout);
        progress.setVisibility(View.GONE);
        progress.setProgress(100);
        mainHandler.removeCallbacks(renderCheck);
        mainHandler.postDelayed(renderCheck, RENDER_CHECK_MS);
      }

      @Override
      public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (request.isForMainFrame()) {
          loadingDone = true;
          mainHandler.removeCallbacks(loadTimeout);
          showLoading(false);
          progress.setVisibility(View.GONE);
          errorText.setText("Connection failed or the page is unavailable.");
          errorView.setVisibility(View.VISIBLE);
        }
      }

      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        return APP_HOST.equals(uri.getHost()) ? bundledResponse(uri) : null;
      }

      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return handleUrl(request.getUrl().toString());
      }
    });

    // Keep the system bars: hiding them puts the bottom tabs in the navigation gesture area.
    getWindow().setStatusBarColor(APP_BACKGROUND);
    getWindow().setNavigationBarColor(APP_BACKGROUND);

    String startUrl = startUrl();
    currentUrl = startUrl;
    showLoading(true);
    mainHandler.postDelayed(loadTimeout, LOAD_TIMEOUT_MS);
    // Starting the browser engine blocks this thread: let the first animation frames out before it.
    loadingView.postDelayed(() -> web.loadUrl(startUrl), 80);
  }

  private boolean hasLocationPermission() {
    return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
  }

  @Override
  public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
    super.onRequestPermissionsResult(requestCode, permissions, results);
    if (requestCode != REQUEST_LOCATION || locationCallback == null) return;
    locationCallback.invoke(locationOrigin, hasLocationPermission(), false);
    locationCallback = null;
  }

  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    super.onActivityResult(requestCode, resultCode, data);
    if (requestCode != REQUEST_PHOTO || photoCallback == null) return;
    photoCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
    photoCallback = null;
  }

  /** Android 15+ draws apps behind the system bars: keep the UI clear of the bars and keyboard. */
  private void applyInsets() {
    if (Build.VERSION.SDK_INT < 35) return;
    View content = findViewById(android.R.id.content);
    content.setBackgroundColor(APP_BACKGROUND);
    content.setOnApplyWindowInsetsListener((view, insets) -> {
      Insets bars = insets.getInsets(
          WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
      view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
      return WindowInsets.CONSUMED;
    });
  }

  /** The animation only runs while it is visible. */
  private void showLoading(boolean show) {
    mainHandler.removeCallbacks(hideLoading);
    if (show && loadingView.getVisibility() != View.VISIBLE || loadingSince == 0) loadingSince = SystemClock.uptimeMillis();
    loadingView.setVisibility(show ? View.VISIBLE : View.GONE);
    Drawable animation = ((ImageView) findViewById(R.id.loading_animation)).getDrawable();
    if (!(animation instanceof Animatable)) return;
    if (show) ((Animatable) animation).start();
    else ((Animatable) animation).stop();
  }

  private boolean handleUrl(String url) {
    Uri uri = Uri.parse(url);
    String scheme = uri.getScheme();
    if (scheme == null) return true;

    boolean sameHost = uri.getHost() != null && uri.getHost().equals(APP_HOST);
    boolean https = "https".equalsIgnoreCase(scheme);
    boolean http = "http".equalsIgnoreCase(scheme);

    if (sameHost && (https || (http && BuildConfig.DEBUG))) return false; // load in WebView

    if (https || (http && BuildConfig.DEBUG)) {
      try {
        // No resolveActivity() check: Android 11+ hides other apps from it.
        startActivity(new Intent(Intent.ACTION_VIEW, uri));
      } catch (Exception e) {
        Log.w(TAG, "Open external link failed", e);
      }
      return true;
    }
    return true; // block file/content/other schemes
  }

  /** The UI shares the API's scheme so a debug http API is not blocked as mixed content. */
  private static String startUrl() {
    String scheme = BuildConfig.PWA_URL.startsWith("https://") ? "https" : "http";
    return scheme + "://" + APP_HOST + "/";
  }

  /** Serves the React build from assets/web; unknown routes fall back to index.html (SPA). */
  private WebResourceResponse bundledResponse(Uri uri) {
    String path = uri.getPath() == null ? "" : uri.getPath().replaceFirst("^/+", "");
    boolean isFile = path.substring(path.lastIndexOf('/') + 1).contains(".");
    String file = isFile ? path : "index.html";
    try {
      InputStream body = getAssets().open("web/" + file);
      return new WebResourceResponse(mimeType(file), "utf-8", body);
    } catch (IOException e) {
      Log.w(TAG, "Bundled file not found: " + file);
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
          Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
  }

  private static String mimeType(String file) {
    if (file.endsWith(".html")) return "text/html";
    if (file.endsWith(".js")) return "text/javascript";
    if (file.endsWith(".css")) return "text/css";
    if (file.endsWith(".svg")) return "image/svg+xml";
    if (file.endsWith(".png")) return "image/png";
    if (file.endsWith(".webmanifest")) return "application/manifest+json";
    return "application/octet-stream";
  }

  private void retry() {
    loadingDone = false;
    showLoading(true);
    errorView.setVisibility(View.GONE);
    progress.setVisibility(View.VISIBLE);
    mainHandler.removeCallbacks(loadTimeout);
    mainHandler.postDelayed(loadTimeout, LOAD_TIMEOUT_MS);
    if (currentUrl != null) web.loadUrl(currentUrl);
    else web.loadUrl(startUrl());
  }

  private void showError(String message) {
    loadingDone = true;
    mainHandler.removeCallbacks(loadTimeout);
    progress.setVisibility(View.GONE);
    showLoading(false);
    errorText.setText(message);
    errorView.setVisibility(View.VISIBLE);
  }

  @Override
  public void onBackPressed() {
    if (web != null && web.canGoBack()) web.goBack();
    else super.onBackPressed();
  }
}