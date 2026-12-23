package com.gvixr.fightfinder;

import android.app.Activity;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.content.Intent;
import android.util.Log;

public class MainActivity extends Activity {
  private static final String TAG = "FightFinder";
  private WebView web;
  private ProgressBar progress;
  private TextView errorText;
  private View errorView;
  private String currentUrl;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    setContentView(R.layout.activity_main);

    web = findViewById(R.id.webview);
    progress = findViewById(R.id.progress);
    errorView = findViewById(R.id.error_view);
    errorText = findViewById(R.id.error_text);
    ((Button) findViewById(R.id.retry_button)).setOnClickListener(v -> retry());

    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    settings.setSafeBrowsingEnabled(true);
    settings.setJavaScriptCanOpenWindowsAutomatically(false);
    settings.setSupportMultipleWindows(false);
    settings.setLoadsImagesAutomatically(true);

    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public void onProgressChanged(WebView view, int newProgress) {
        progress.setProgress(newProgress);
      }
    });

    web.setWebViewClient(new WebViewClient() {
      @Override
      public void onPageStarted(WebView view, String url, Bitmap favicon) {
        currentUrl = url;
        progress.setVisibility(View.VISIBLE);
        progress.setProgress(0);
        errorView.setVisibility(View.GONE);
      }

      @Override
      public void onPageFinished(WebView view, String url) {
        progress.setVisibility(View.GONE);
        progress.setProgress(100);
      }

      @Override
      public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (request.isForMainFrame()) {
          progress.setVisibility(View.GONE);
          errorText.setText("Connection failed or the page is unavailable.");
          errorView.setVisibility(View.VISIBLE);
        }
      }

      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return handleUrl(request.getUrl().toString());
      }
    });

    enableImmersive();

    String startUrl = BuildConfig.PWA_URL;
    if (startUrl == null || startUrl.trim().isEmpty()) {
      showError("App URL is not configured.");
      return;
    }
    currentUrl = startUrl;
    web.loadUrl(startUrl);
  }

  private boolean handleUrl(String url) {
    Uri uri = Uri.parse(url);
    String scheme = uri.getScheme();
    if (scheme == null) return true;

    boolean sameHost = uri.getHost() != null && uri.getHost().equals(appHost());
    boolean https = "https".equalsIgnoreCase(scheme);
    boolean http = "http".equalsIgnoreCase(scheme);

    if (sameHost && (https || (http && BuildConfig.DEBUG))) return false; // load in WebView

    if (https || (http && BuildConfig.DEBUG)) {
      try {
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        if (intent.resolveActivity(getPackageManager()) != null) {
          startActivity(intent);
          return true;
        }
      } catch (Exception e) {
        Log.w(TAG, "Open external link failed", e);
      }
      return true;
    }
    return true; // block file/content/other schemes
  }

  private String appHost() {
    Uri u = Uri.parse(BuildConfig.PWA_URL);
    return u.getHost();
  }

  private void retry() {
    errorView.setVisibility(View.GONE);
    if (currentUrl != null) web.loadUrl(currentUrl);
    else web.loadUrl(BuildConfig.PWA_URL);
  }

  private void showError(String message) {
    progress.setVisibility(View.GONE);
    errorText.setText(message);
    errorView.setVisibility(View.VISIBLE);
  }

  private void enableImmersive() {
    View decor = getWindow().getDecorView();
    decor.setSystemUiVisibility(
        View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
  }

  @Override
  public void onBackPressed() {
    if (web != null && web.canGoBack()) web.goBack();
    else super.onBackPressed();
  }
}