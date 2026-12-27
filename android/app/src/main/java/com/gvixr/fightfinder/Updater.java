package com.gvixr.fightfinder;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.util.Log;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Downloads a release from this project's GitHub page and hands it to Android's installer.
 * Android asks the user to confirm, and refuses any file not signed with the installed app's key.
 */
final class Updater {
  interface Listener {
    void onUpdate(String state, int percent, String message);
  }

  private static final String TAG = "FightFinder";
  private static final String RELEASES = "https://github.com/GVIXR/fight-finder/releases/download/";
  private static final long MAX_BYTES = 100L * 1024 * 1024;

  private final Context context;
  private final Listener listener;
  private final AtomicBoolean busy = new AtomicBoolean();
  private static Updater active;

  /** Not exported (see the manifest), so other apps cannot send a false status. */
  public static final class StatusReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
      if (active != null) active.onStatus(intent);
    }
  }

  Updater(Context context, Listener listener) {
    this.context = context;
    this.listener = listener;
    active = this;
  }

  void close() {
    if (active == this) active = null;
  }

  void start(String url, String sha256) {
    if (url == null || !url.startsWith(RELEASES) || sha256 == null || !sha256.matches("[0-9a-f]{64}")) {
      listener.onUpdate("failed", 0, "This update link is not valid.");
      return;
    }
    if (!busy.compareAndSet(false, true)) return;
    new Thread(() -> {
      try {
        install(url, sha256);
      } catch (IOException e) {
        Log.w(TAG, "Update failed", e);
        listener.onUpdate("failed", 0, "The download failed. Check your connection and storage, then try again.");
      } catch (Exception e) {
        Log.w(TAG, "Update failed", e);
        listener.onUpdate("failed", 0, "The update could not be installed.");
      } finally {
        busy.set(false);
      }
    }, "updater").start();
  }

  private void install(String url, String sha256) throws Exception {
    PackageInstaller installer = context.getPackageManager().getPackageInstaller();
    PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
    params.setAppPackageName(context.getPackageName());
    int id = installer.createSession(params);
    boolean committed = false;
    try (PackageInstaller.Session session = installer.openSession(id)) {
      if (!sha256.equals(download(url, session))) {
        listener.onUpdate("failed", 0, "The downloaded file is damaged. Please try again.");
        return;
      }
      listener.onUpdate("installing", 100, "");
      Intent status = new Intent(context, StatusReceiver.class);
      // The installer adds its result to this intent, so it has to be mutable.
      int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
      session.commit(PendingIntent.getBroadcast(context, id, status, flags).getIntentSender());
      committed = true;
    } finally {
      if (!committed) installer.abandonSession(id);
    }
  }

  /** Writes the file into the session and returns its SHA-256. */
  private String download(String url, PackageInstaller.Session session) throws Exception {
    HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
    connection.setConnectTimeout(20000);
    connection.setReadTimeout(30000);
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    try {
      if (connection.getResponseCode() != 200) throw new IOException("HTTP " + connection.getResponseCode());
      long total = connection.getContentLengthLong();
      try (InputStream in = connection.getInputStream(); OutputStream out = session.openWrite("update.apk", 0, total)) {
        byte[] buffer = new byte[65536];
        long done = 0;
        int shown = -1;
        for (int n; (n = in.read(buffer)) > 0; ) {
          done += n;
          if (done > MAX_BYTES) throw new IOException("File too large");
          out.write(buffer, 0, n);
          digest.update(buffer, 0, n);
          int percent = total > 0 ? (int) (100 * done / total) : 0;
          if (percent != shown) listener.onUpdate("downloading", shown = percent, "");
        }
        session.fsync(out);
      }
    } finally {
      connection.disconnect();
    }
    StringBuilder hex = new StringBuilder();
    for (byte b : digest.digest()) hex.append(String.format(Locale.ROOT, "%02x", b));
    return hex.toString();
  }

  private void onStatus(Intent intent) {
    int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
    if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
      Intent confirm = Build.VERSION.SDK_INT >= 33
          ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class)
          : intent.getParcelableExtra(Intent.EXTRA_INTENT);
      if (confirm != null) context.startActivity(confirm);
      return;
    }
    if (status == PackageInstaller.STATUS_SUCCESS) return; // Android restarts the app itself
    Log.w(TAG, "Install status " + status + ": " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
    String message;
    if (status == PackageInstaller.STATUS_FAILURE_ABORTED) message = "The update was cancelled.";
    else if (status == PackageInstaller.STATUS_FAILURE_STORAGE) message = "There is not enough free storage.";
    else if (status == PackageInstaller.STATUS_FAILURE_CONFLICT || status == PackageInstaller.STATUS_FAILURE_INCOMPATIBLE)
      message = "This app was installed from a test build. Uninstall it once, then install the new version from GitHub. Your account is safe.";
    else message = "Android could not install the update.";
    listener.onUpdate("failed", 0, message);
  }
}
