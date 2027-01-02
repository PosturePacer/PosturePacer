package app.posturepacer.live;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.app.PendingIntent;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.BluetoothStatusCodes;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Queue;
import java.util.UUID;

public class MainActivity extends Activity {
    public static final String LIVE_URL = "https://posturepacer.vercel.app/";
    public static volatile boolean isInBackground = false;
    public static volatile boolean hasWindowFocus = true;

    private static final String RELEASE_API_URL = "https://posturepacer.vercel.app/android-version.json";
    private static final String APK_DOWNLOAD_URL = "https://posturepacer.vercel.app/downloads/posturepacer.apk";
    private static final String ACTION_INSTALL_RESULT = "app.posturepacer.live.ACTION_INSTALL_RESULT";
    private static final int REQ_PERMISSIONS = 2001;
    private static final int REQ_FILE_CHOOSER = 2002;
    private static final int REQ_INSTALL_RESULT = 2003;
    private static final String PREFS_NAME = "posturepacer_native_store";
    private static final String KEY_SNAPSHOT = "localstorage_snapshot_v1";
    private static final String KEY_THEME = "pots_theme_v1";

    private static final UUID UUID_HR_SERVICE = UUID.fromString("0000180d-0000-1000-8000-00805f9b34fb");
    private static final UUID UUID_HR_CHAR = UUID.fromString("00002a37-0000-1000-8000-00805f9b34fb");
    private static final UUID UUID_CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");

    private static final UUID UUID_FTMS_SERVICE = UUID.fromString("00001826-0000-1000-8000-00805f9b34fb");
    private static final UUID UUID_FTMS_FEATURE = UUID.fromString("00002acc-0000-1000-8000-00805f9b34fb");
    private static final UUID UUID_FTMS_BIKE_DATA = UUID.fromString("00002ad2-0000-1000-8000-00805f9b34fb");
    private static final UUID UUID_FTMS_RES_RANGE = UUID.fromString("00002ad6-0000-1000-8000-00805f9b34fb");
    private static final UUID UUID_FTMS_POW_RANGE = UUID.fromString("00002ad8-0000-1000-8000-00805f9b34fb");
    private static final UUID UUID_FTMS_CONTROL = UUID.fromString("00002ad9-0000-1000-8000-00805f9b34fb");

    private FrameLayout rootView;
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private Handler mainHandler;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;

    private BluetoothGatt bluetoothGatt;
    private BluetoothLeScanner bleScanner;
    private boolean bleScanning = false;
    private final LinkedHashMap<String, BluetoothDevice> discoveredHrDevices = new LinkedHashMap<>();
    private AlertDialog blePickerDialog;
    private boolean blePickerScheduled = false;
    private int bleScanGen = 0;

    private BluetoothGatt bikeGatt;
    private BluetoothLeScanner bikeScanner;
    private boolean bikeScanning = false;
    private boolean bikeScanAll = false;
    private final LinkedHashMap<String, BluetoothDevice> discoveredBikeDevices = new LinkedHashMap<>();
    private AlertDialog bikePickerDialog;
    private boolean bikePickerScheduled = false;
    private final Queue<Runnable> bikeOpQueue = new ArrayDeque<>();
    private boolean bikeOpInFlight = false;

    private static boolean isTrustedAppUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (scheme == null || host == null) return false;
        if (!"https".equalsIgnoreCase(scheme)) return false;
        return "posturepacer.vercel.app".equalsIgnoreCase(host);
    }

    private void applySystemTheme(String themeId) {
        final boolean isDaylight = "daylight".equals(themeId);
        final boolean isMidnight = "midnight".equals(themeId);
        final int bgColor = Color.parseColor(isDaylight ? "#F6F3EC" : isMidnight ? "#0F1621" : "#131416");

        Window w = getWindow();
        if (w != null) {
            w.setStatusBarColor(bgColor);
            w.setNavigationBarColor(bgColor);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowInsetsController ctrl = w.getInsetsController();
                if (ctrl != null) {
                    int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                            | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    ctrl.setSystemBarsAppearance(isDaylight ? mask : 0, mask);
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                View decor = w.getDecorView();
                int flags = decor.getSystemUiVisibility();
                int lightMask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                decor.setSystemUiVisibility(isDaylight ? (flags | lightMask) : (flags & ~lightMask));
            }
        }
        if (rootView != null) rootView.setBackgroundColor(bgColor);
        if (webView != null) webView.setBackgroundColor(bgColor);
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        mainHandler = new Handler(Looper.getMainLooper());

        SharedPreferences sp = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String savedTheme = sp.getString(KEY_THEME, "nordic");

        rootView = new FrameLayout(this);
        rootView.setFitsSystemWindows(true);
        rootView.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else {
                v.setPadding(
                        insets.getSystemWindowInsetLeft(),
                        insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(),
                        insets.getSystemWindowInsetBottom()
                );
            }
            return insets;
        });

        webView = new WebView(this);
        rootView.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
        setContentView(rootView);
        applySystemTheme(savedTheme);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);

        try {
            tts = new TextToSpeech(getApplicationContext(), status -> {
                if (status == TextToSpeech.SUCCESS && tts != null) {
                    tts.setLanguage(new Locale("sv", "SE"));
                    tts.setSpeechRate(0.95f);
                    ttsReady = true;
                }
            });
        } catch (Exception ignored) {}

        webView.addJavascriptInterface(new CardioBridge(), "AndroidCardio");
        webView.addJavascriptInterface(new StorageBridge(), "AndroidStorage");
        webView.addJavascriptInterface(new BleBridge(), "AndroidBle");
        webView.addJavascriptInterface(new TtsBridge(), "AndroidTts");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isTrustedAppUri(uri)) {
                    return false;
                }
                String scheme = uri != null && uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
                if ("https".equals(scheme) || "http".equals(scheme) || "mailto".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {}
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(request::deny);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePath, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = filePath;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        webView.loadUrl(LIVE_URL);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null && ACTION_INSTALL_RESULT.equals(intent.getAction())) {
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirmIntent = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (confirmIntent != null) {
                    try {
                        startActivity(confirmIntent);
                    } catch (Exception e) {
                        Toast.makeText(this, "Could not open the install dialog.", Toast.LENGTH_LONG).show();
                    }
                }
            } else if (status == PackageInstaller.STATUS_SUCCESS) {
                Toast.makeText(this, "Update complete!", Toast.LENGTH_SHORT).show();
            } else if (status != PackageInstaller.STATUS_FAILURE_ABORTED) {
                Toast.makeText(this, "Could not install the update.", Toast.LENGTH_LONG).show();
            }
        }
    }

    private void checkForAppUpdate() {
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                long localCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                        ? pi.getLongVersionCode()
                        : pi.versionCode;

                String sep = RELEASE_API_URL.contains("?") ? "&" : "?";
                conn = (HttpURLConnection) new URL(RELEASE_API_URL + sep + "t=" + System.currentTimeMillis()).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setUseCaches(false);
                conn.setRequestProperty("Cache-Control", "no-cache");
                conn.setRequestProperty("Accept", "application/json");
                conn.setRequestProperty("User-Agent", "PosturePacer-Android");
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);
                if (conn.getResponseCode() != 200) return;

                StringBuilder sb = new StringBuilder();
                try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"))) {
                    String line;
                    while ((line = br.readLine()) != null) sb.append(line);
                }
                JSONObject json = new JSONObject(sb.toString());
                long remoteCode = json.optLong("versionCode", 0);
                if (remoteCode <= localCode) return;

                String vName = json.optString("versionName", "").trim();
                final String remoteVersion = vName.isEmpty() ? String.valueOf(remoteCode) : vName;
                String candidateUrl = json.optString("apkUrl", APK_DOWNLOAD_URL).trim();
                final String downloadUrl = isTrustedAppUri(Uri.parse(candidateUrl)) ? candidateUrl : APK_DOWNLOAD_URL;

                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    new AlertDialog.Builder(MainActivity.this)
                            .setTitle("New update (v" + remoteVersion + ")")
                            .setMessage("A new version of PosturePacer is ready. Download and install it now?")
                            .setPositiveButton("Update now", (d, w) -> startApkUpdate(downloadUrl))
                            .setNegativeButton("Later", null)
                            .show();
                });
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    @SuppressWarnings("deprecation")
    private byte[] getPrimaryCertDigest(PackageInfo info) {
        if (info == null) return null;
        try {
            Signature[] sigs = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                SigningInfo si = info.signingInfo;
                if (si != null) {
                    sigs = si.hasMultipleSigners() ? si.getApkContentsSigners() : si.getSigningCertificateHistory();
                }
            }
            if (sigs == null || sigs.length == 0) {
                sigs = info.signatures;
            }
            if (sigs == null || sigs.length == 0 || sigs[0] == null) return null;
            return MessageDigest.getInstance("SHA-256").digest(sigs[0].toByteArray());
        } catch (Exception e) {
            return null;
        }
    }

    @SuppressWarnings("deprecation")
    private boolean verifyDownloadedApk(File apkFile) {
        if (apkFile == null || !apkFile.exists()) return false;
        try {
            PackageManager pm = getPackageManager();
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? PackageManager.GET_SIGNING_CERTIFICATES
                    : PackageManager.GET_SIGNATURES;
            PackageInfo installed = pm.getPackageInfo(getPackageName(), flags);
            PackageInfo archive = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), flags);
            if (installed == null || archive == null) return false;
            if (!getPackageName().equals(archive.packageName)) return false;
            long installedCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? installed.getLongVersionCode()
                    : installed.versionCode;
            long archiveCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? archive.getLongVersionCode()
                    : archive.versionCode;
            if (archiveCode < installedCode) return false;

            byte[] installedDigest = getPrimaryCertDigest(installed);
            byte[] archiveDigest = getPrimaryCertDigest(archive);
            return installedDigest != null && archiveDigest != null && Arrays.equals(installedDigest, archiveDigest);
        } catch (Exception e) {
            return false;
        }
    }

    private void startApkUpdate(final String apkUrl) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
            Toast.makeText(this, "Allow installing unknown apps for this app, then press back.", Toast.LENGTH_LONG).show();
            try {
                Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                startActivity(intent);
            } catch (Exception ignored) {}
            return;
        }
        if (apkUrl == null || !isTrustedAppUri(Uri.parse(apkUrl))) {
            Toast.makeText(this, "Untrusted update URL.", Toast.LENGTH_LONG).show();
            return;
        }
        Toast.makeText(this, "Downloading update…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                String sep = apkUrl.contains("?") ? "&" : "?";
                String currentUrl = apkUrl + sep + "t=" + System.currentTimeMillis();
                int code = -1;
                for (int hop = 0; hop < 5; hop++) {
                    if (!isTrustedAppUri(Uri.parse(currentUrl))) {
                        runOnUiThread(() -> Toast.makeText(MainActivity.this, "Blocked untrusted update redirect.", Toast.LENGTH_LONG).show());
                        return;
                    }
                    if (conn != null) conn.disconnect();
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setUseCaches(false);
                    conn.setRequestProperty("Cache-Control", "no-cache");
                    conn.setRequestProperty("User-Agent", "PosturePacer-Android");
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    code = conn.getResponseCode();
                    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                        String loc = conn.getHeaderField("Location");
                        if (loc == null || loc.isEmpty()) break;
                        currentUrl = new URL(new URL(currentUrl), loc).toString();
                        continue;
                    }
                    break;
                }
                if (code != 200) {
                    final int finalCode = code;
                    runOnUiThread(() -> Toast.makeText(MainActivity.this, "Could not download the update (HTTP " + finalCode + ").", Toast.LENGTH_LONG).show());
                    return;
                }

                File outFile = new File(getCacheDir(), ApkUpdateProvider.APK_FILENAME);
                File tmpFile = new File(getCacheDir(), ApkUpdateProvider.APK_FILENAME + ".tmp");
                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(tmpFile)) {
                    byte[] buf = new byte[16384];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                    }
                    out.flush();
                }
                if (outFile.exists()) outFile.delete();
                if (!tmpFile.renameTo(outFile) || outFile.length() < 10000) {
                    if (tmpFile.exists()) tmpFile.delete();
                    runOnUiThread(() -> Toast.makeText(MainActivity.this, "Downloaded file was incomplete.", Toast.LENGTH_LONG).show());
                    return;
                }

                if (!verifyDownloadedApk(outFile)) {
                    outFile.delete();
                    runOnUiThread(() -> Toast.makeText(MainActivity.this, "Update verification failed. Installation aborted.", Toast.LENGTH_LONG).show());
                    return;
                }

                final Uri apkUri = Uri.parse("content://" + ApkUpdateProvider.AUTHORITY + "/" + ApkUpdateProvider.APK_FILENAME);
                runOnUiThread(() -> {
                    try {
                        Intent install = new Intent(Intent.ACTION_VIEW);
                        install.setDataAndType(apkUri, "application/vnd.android.package-archive");
                        install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(install);
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "Could not open the installer.", Toast.LENGTH_LONG).show();
                    }
                });
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Update failed.", Toast.LENGTH_LONG).show());
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private boolean hasNotificationPermissionInternal() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private boolean hasBluetoothPermissionInternal() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED
                    && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
        }
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void emitPermissionsChanged() {
        final boolean notif = hasNotificationPermissionInternal();
        final boolean ble = hasBluetoothPermissionInternal();
        runOnUiThread(() -> {
            if (webView != null) {
                String js = "window.dispatchEvent(new CustomEvent('pots-permissions-changed',{detail:{notifications:"
                        + notif + ",bluetooth:" + ble + "}}));";
                webView.evaluateJavascript(js, null);
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_PERMISSIONS) {
            emitPermissionsChanged();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        isInBackground = false;
        hasWindowFocus = true;
        CardioForegroundService.onAppForegroundChanged(false);
        emitPermissionsChanged();
    }

    @Override
    protected void onPause() {
        super.onPause();
        isInBackground = true;
        hasWindowFocus = false;
        CardioForegroundService.onAppForegroundChanged(true);
        BreathingAudioFocus.clearForeground(this);
        CookieManager.getInstance().flush();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        hasWindowFocus = hasFocus;
        CardioForegroundService.onWindowFocusChanged(hasFocus);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            moveTaskToBack(true);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE_CHOOSER) {
            if (filePathCallback != null) {
                Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onDestroy() {
        BreathingAudioFocus.clearForeground(this);
        if (!isChangingConfigurations()) {
            CardioForegroundService.stopActiveService(this);
        }
        try {
            if (blePickerDialog != null && blePickerDialog.isShowing()) {
                blePickerDialog.dismiss();
            }
        } catch (Exception ignored) {}
        blePickerDialog = null;
        try {
            if (bikePickerDialog != null && bikePickerDialog.isShowing()) {
                bikePickerDialog.dismiss();
            }
        } catch (Exception ignored) {}
        bikePickerDialog = null;
        if (mainHandler != null) {
            mainHandler.removeCallbacksAndMessages(null);
        }
        try {
            if (tts != null) {
                tts.stop();
                tts.shutdown();
                tts = null;
            }
        } catch (Exception ignored) {}
        closeHrGattSafe();
        closeBikeGattSafe();
        super.onDestroy();
    }

    public class TtsBridge {
        private String currentLangTag = "sv-SE";

        @JavascriptInterface
        public void setLanguage(String langTag) {
            if (tts == null || langTag == null || langTag.isEmpty()) return;
            try {
                if (!langTag.equals(currentLangTag)) {
                    tts.setLanguage(Locale.forLanguageTag(langTag));
                    currentLangTag = langTag;
                }
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void speak(String text, float volume) {
            if (!ttsReady || tts == null || text == null || text.isEmpty()) return;
            try {
                Bundle params = new Bundle();
                params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, Math.max(0f, Math.min(1f, volume)));
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, "pots_ui_tts");
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void speakLang(String text, float volume, String langTag) {
            if (!ttsReady || tts == null || text == null || text.isEmpty()) return;
            setLanguage(langTag);
            speak(text, volume);
        }

        @JavascriptInterface
        public void stop() {
            try {
                if (tts != null) tts.stop();
            } catch (Exception ignored) {}
        }
    }

    public class CardioBridge {
        @JavascriptInterface
        public boolean hasNotificationPermission() {
            return hasNotificationPermissionInternal();
        }

        @JavascriptInterface
        public boolean requestPermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (!hasNotificationPermissionInternal()) {
                    runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_PERMISSIONS));
                } else {
                    emitPermissionsChanged();
                }
            } else {
                emitPermissionsChanged();
            }
            return true;
        }

        @JavascriptInterface
        public void syncWorkout(String planJson) {
            if (planJson == null || planJson.isEmpty()) return;
            mainHandler.post(() -> {
                if (CardioForegroundService.syncActivePlan(planJson)) {
                    return;
                }
                try {
                    Intent i = new Intent(MainActivity.this, CardioForegroundService.class);
                    i.setAction(CardioForegroundService.ACTION_SYNC);
                    i.putExtra("plan", planJson);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        startForegroundService(i);
                    } else {
                        startService(i);
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void updatePulse(int pulse) {
            CardioForegroundService.updateLivePulse(pulse);
        }

        @JavascriptInterface
        public String drainHrSamples() {
            return CardioForegroundService.drainHrSamplesJson();
        }

        @JavascriptInterface
        public String drainBlePackets() {
            return CardioForegroundService.drainBlePacketsJson();
        }

        @JavascriptInterface
        public void stopWorkout() {
            mainHandler.post(() -> CardioForegroundService.stopActiveService(MainActivity.this));
        }

        @JavascriptInterface
        public void setBreathingSessionDuck(boolean active) {
            BreathingAudioFocus.setForegroundSessionDuck(MainActivity.this, active);
        }

        // Behållna som no-ops så att en ev. cachad äldre JS-bundle aldrig kraschar eller pumpar volymen.
        @JavascriptInterface
        public void requestBreathingDuck(int durationMs) {}

        @JavascriptInterface
        public void setBreathingContinuousFocus(boolean active) {}

        @JavascriptInterface
        public void setBreathingVoiceFocus(boolean active) {}
    }

    public class StorageBridge {
        @JavascriptInterface
        public void saveSnapshot(String json) {
            if (json == null || json.isEmpty()) return;
            SharedPreferences sp = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            sp.edit().putString(KEY_SNAPSHOT, json).apply();
        }

        @JavascriptInterface
        public String loadSnapshot() {
            SharedPreferences sp = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            return sp.getString(KEY_SNAPSHOT, "");
        }

        @JavascriptInterface
        public void clearSnapshot() {
            SharedPreferences sp = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            sp.edit().clear().commit();
        }

        @JavascriptInterface
        public void setTheme(String themeId) {
            final String clean = "daylight".equals(themeId) || "midnight".equals(themeId) ? themeId : "nordic";
            SharedPreferences sp = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            sp.edit().putString(KEY_THEME, clean).apply();
            runOnUiThread(() -> applySystemTheme(clean));
        }

        @JavascriptInterface
        public long getAppVersionCode() {
            try {
                PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                        ? pi.getLongVersionCode()
                        : pi.versionCode;
            } catch (Exception e) {
                return 0;
            }
        }

        @JavascriptInterface
        public void startAppUpdate() {
            runOnUiThread(() -> startApkUpdate(APK_DOWNLOAD_URL));
        }

        @JavascriptInterface
        public boolean saveFileToDownloads(String filename, String content, String mimeType) {
            try {
                if (content == null) return false;
                String rawName = filename != null ? filename : "export.json";
                String safeName = rawName.replaceAll("[/\\\\:*?\"<>|\\x00-\\x1F]", "_").replaceAll("\\.\\.+", "_").trim();
                if (safeName.isEmpty() || safeName.startsWith(".")) safeName = "export.json";
                if (safeName.length() > 120) safeName = safeName.substring(0, 120);
                String lower = safeName.toLowerCase(Locale.ROOT);
                if (!lower.endsWith(".json") && !lower.endsWith(".csv")) {
                    return false;
                }
                final String finalName = safeName;

                byte[] bytes = content.getBytes("UTF-8");
                String safeMime = lower.endsWith(".csv") ? "text/csv" : "application/json";
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, finalName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return false;
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        if (os == null) return false;
                        os.write(bytes);
                        os.flush();
                    }
                } else {
                    if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                        runOnUiThread(() -> {
                            requestPermissions(new String[]{ Manifest.permission.WRITE_EXTERNAL_STORAGE }, 104);
                            Toast.makeText(MainActivity.this, "Please allow storage permission and tap save again.", Toast.LENGTH_LONG).show();
                        });
                        return false;
                    }
                    File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!dir.exists()) dir.mkdirs();
                    File out = new File(dir, finalName);
                    try (FileOutputStream fos = new FileOutputStream(out)) {
                        fos.write(bytes);
                    }
                }
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Saved to Downloads: " + finalName, Toast.LENGTH_LONG).show());
                return true;
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Could not save file to Downloads.", Toast.LENGTH_LONG).show());
                return false;
            }
        }
    }

    public class BleBridge {
        @JavascriptInterface
        public boolean isSupported() {
            return getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE);
        }

        @JavascriptInterface
        public boolean hasBluetoothPermission() {
            return hasBluetoothPermissionInternal();
        }

        @JavascriptInterface
        public void requestBluetoothPermission() {
            if (!hasBluetoothPermissionInternal()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    runOnUiThread(() -> requestPermissions(new String[]{
                            Manifest.permission.BLUETOOTH_SCAN,
                            Manifest.permission.BLUETOOTH_CONNECT
                    }, REQ_PERMISSIONS));
                } else {
                    runOnUiThread(() -> requestPermissions(new String[]{
                            Manifest.permission.ACCESS_FINE_LOCATION
                    }, REQ_PERMISSIONS));
                }
            } else {
                emitPermissionsChanged();
            }
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public void connectHeartRate() {
            try {
                if (!hasBluetoothPermissionInternal()) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        runOnUiThread(() -> requestPermissions(new String[]{
                                Manifest.permission.BLUETOOTH_SCAN,
                                Manifest.permission.BLUETOOTH_CONNECT
                        }, REQ_PERMISSIONS));
                    } else {
                        runOnUiThread(() -> requestPermissions(new String[]{
                                Manifest.permission.ACCESS_FINE_LOCATION
                        }, REQ_PERMISSIONS));
                    }
                    emitBle("{\"status\":\"error\",\"error\":\"Please allow Bluetooth permission and try again\"}");
                    return;
                }
                BluetoothManager bm = (BluetoothManager) getSystemService(Context.BLUETOOTH_SERVICE);
                BluetoothAdapter adapter = bm != null ? bm.getAdapter() : null;
                if (adapter == null || !adapter.isEnabled()) {
                    emitBle("{\"status\":\"error\",\"error\":\"Please turn on Bluetooth\"}");
                    return;
                }
                bleScanner = adapter.getBluetoothLeScanner();
                if (bleScanner == null) {
                    emitBle("{\"status\":\"error\",\"error\":\"Could not start Bluetooth scan\"}");
                    return;
                }
                stopScanSafe();
                synchronized (discoveredHrDevices) {
                    discoveredHrDevices.clear();
                    blePickerScheduled = false;
                }
                runOnUiThread(() -> {
                    if (blePickerDialog != null && blePickerDialog.isShowing()) {
                        try { blePickerDialog.dismiss(); } catch (Exception ignored) {}
                    }
                    blePickerDialog = null;
                });
                bleScanning = true;
                final int scanGen = ++bleScanGen;
                emitBle("{\"status\":\"connecting\"}");
                ScanFilter filter = new ScanFilter.Builder()
                        .setServiceUuid(new ParcelUuid(UUID_HR_SERVICE))
                        .build();
                ScanSettings settings = new ScanSettings.Builder()
                        .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                        .build();
                bleScanner.startScan(Collections.singletonList(filter), settings, scanCallback);
                mainHandler.postDelayed(() -> {
                    if (bleScanning && scanGen == bleScanGen) {
                        int foundCount;
                        synchronized (discoveredHrDevices) {
                            foundCount = discoveredHrDevices.size();
                        }
                        if (foundCount > 0) {
                            showBleDevicePicker(scanGen);
                        } else {
                            stopScanSafe();
                            emitBle("{\"status\":\"error\",\"error\":\"No heart rate monitor found nearby\"}");
                        }
                    }
                }, 12000);
            } catch (Exception e) {
                emitBle("{\"status\":\"error\",\"error\":\"Bluetooth error\"}");
            }
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public void disconnectHeartRate() {
            closeHrGattSafe();
            CardioForegroundService.updateNativePulse(-1);
            emitBle("{\"status\":\"idle\"}");
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public void connectBike(boolean scanAll) {
            try {
                if (!hasBluetoothPermissionInternal()) {
                    requestBluetoothPermission();
                    emitBikeBle("{\"status\":\"error\",\"error\":\"Please allow Bluetooth permission and try again\"}");
                    return;
                }
                BluetoothManager bm = (BluetoothManager) getSystemService(Context.BLUETOOTH_SERVICE);
                BluetoothAdapter adapter = bm != null ? bm.getAdapter() : null;
                if (adapter == null || !adapter.isEnabled()) {
                    emitBikeBle("{\"status\":\"error\",\"error\":\"Please turn on Bluetooth\"}");
                    return;
                }
                bikeScanner = adapter.getBluetoothLeScanner();
                if (bikeScanner == null) {
                    emitBikeBle("{\"status\":\"error\",\"error\":\"Could not start Bluetooth scan\"}");
                    return;
                }
                stopBikeScanSafe();
                synchronized (discoveredBikeDevices) {
                    discoveredBikeDevices.clear();
                    bikePickerScheduled = false;
                }
                runOnUiThread(() -> {
                    if (bikePickerDialog != null && bikePickerDialog.isShowing()) {
                        try { bikePickerDialog.dismiss(); } catch (Exception ignored) {}
                    }
                    bikePickerDialog = null;
                });
                bikeScanAll = scanAll;
                bikeScanning = true;
                emitBikeBle("{\"status\":\"connecting\"}");
                ScanSettings settings = new ScanSettings.Builder()
                        .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                        .build();
                if (scanAll) {
                    bikeScanner.startScan(null, settings, bikeScanCallback);
                } else {
                    ScanFilter filter = new ScanFilter.Builder()
                            .setServiceUuid(new ParcelUuid(UUID_FTMS_SERVICE))
                            .build();
                    bikeScanner.startScan(Collections.singletonList(filter), settings, bikeScanCallback);
                }
                mainHandler.postDelayed(() -> {
                    if (bikeScanning) {
                        int foundCount;
                        synchronized (discoveredBikeDevices) {
                            foundCount = discoveredBikeDevices.size();
                        }
                        if (foundCount > 0) {
                            showBikeDevicePicker();
                        } else {
                            stopBikeScanSafe();
                            emitBikeBle("{\"status\":\"error\",\"error\":\"" + (scanAll ? "No Bluetooth devices found nearby" : "No FTMS bike found nearby") + "\"}");
                        }
                    }
                }, 12000);
            } catch (Exception e) {
                emitBikeBle("{\"status\":\"error\",\"error\":\"Bluetooth bike scan error\"}");
            }
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public void disconnectBike() {
            closeBikeGattSafe();
            emitBikeBle("{\"status\":\"idle\"}");
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public void writeBikeControlPoint(String base64Payload) {
            if (base64Payload == null || base64Payload.isEmpty()) return;
            final byte[] payload;
            try {
                payload = Base64.decode(base64Payload, Base64.DEFAULT);
            } catch (Exception e) {
                emitBikeBle("{\"status\":\"error\",\"error\":\"Invalid control point payload\"}");
                return;
            }
            final BluetoothGatt g = bikeGatt;
            if (g == null) return;
            enqueueBikeOp(() -> {
                BluetoothGattService svc = g.getService(UUID_FTMS_SERVICE);
                BluetoothGattCharacteristic ch = svc != null ? svc.getCharacteristic(UUID_FTMS_CONTROL) : null;
                if (ch == null) {
                    finishBikeOp();
                    return;
                }
                ch.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
                boolean ok;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    ok = g.writeCharacteristic(ch, payload, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == BluetoothStatusCodes.SUCCESS;
                } else {
                    ch.setValue(payload);
                    ok = g.writeCharacteristic(ch);
                }
                if (!ok) {
                    finishBikeOp();
                }
            });
        }
    }

    @SuppressLint("MissingPermission")
    private void stopScanSafe() {
        if (bleScanning && bleScanner != null) {
            try { bleScanner.stopScan(scanCallback); } catch (Exception ignored) {}
        }
        bleScanning = false;
        bleScanGen++;
    }

    @SuppressLint("MissingPermission")
    private void closeHrGattSafe() {
        stopScanSafe();
        BluetoothGatt prev = bluetoothGatt;
        bluetoothGatt = null;
        if (prev != null) {
            try {
                prev.disconnect();
                prev.close();
            } catch (Exception ignored) {}
        }
    }

    @SuppressLint("MissingPermission")
    private void showBleDevicePicker(int expectedGen) {
        if (!bleScanning || expectedGen != bleScanGen) return;
        stopScanSafe();
        final List<BluetoothDevice> devices;
        synchronized (discoveredHrDevices) {
            devices = new ArrayList<>(discoveredHrDevices.values());
        }
        if (devices.isEmpty()) {
            emitBle("{\"status\":\"error\",\"error\":\"No heart rate monitor found nearby\"}");
            return;
        }
        final String[] labels = new String[devices.size()];
        for (int i = 0; i < devices.size(); i++) {
            BluetoothDevice d = devices.get(i);
            String name = d.getName();
            if (name == null || name.trim().isEmpty()) name = "Heart rate monitor";
            String addr = d.getAddress();
            String suffix = (addr != null && addr.length() >= 5) ? " (" + addr.substring(addr.length() - 5) + ")" : "";
            labels[i] = name + suffix;
        }
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) {
                emitBle("{\"status\":\"idle\"}");
                return;
            }
            if (blePickerDialog != null && blePickerDialog.isShowing()) {
                try { blePickerDialog.dismiss(); } catch (Exception ignored) {}
            }
            blePickerDialog = new AlertDialog.Builder(MainActivity.this)
                    .setTitle("Välj pulsmätare / Select HR monitor")
                    .setItems(labels, (dialog, which) -> {
                        if (which >= 0 && which < devices.size()) {
                            BluetoothDevice selected = devices.get(which);
                            closeHrGattSafe();
                            bluetoothGatt = selected.connectGatt(MainActivity.this, true, gattCallback, BluetoothDevice.TRANSPORT_LE);
                        }
                    })
                    .setNegativeButton(android.R.string.cancel, (dialog, which) -> emitBle("{\"status\":\"idle\"}"))
                    .setOnCancelListener(dialog -> emitBle("{\"status\":\"idle\"}"))
                    .show();
        });
    }

    private final ScanCallback scanCallback = new ScanCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onScanResult(int callbackType, ScanResult result) {
            if (!bleScanning) return;
            BluetoothDevice device = result.getDevice();
            if (device == null) return;
            String addr = device.getAddress();
            if (addr == null) return;
            boolean shouldSchedule = false;
            final int scanGen = bleScanGen;
            synchronized (discoveredHrDevices) {
                discoveredHrDevices.put(addr, device);
                if (!blePickerScheduled) {
                    blePickerScheduled = true;
                    shouldSchedule = true;
                }
            }
            if (shouldSchedule) {
                mainHandler.postDelayed(() -> showBleDevicePicker(scanGen), 2200);
            }
        }

        @Override
        public void onScanFailed(int errorCode) {
            if (!bleScanning) return;
            stopScanSafe();
            emitBle("{\"status\":\"error\",\"error\":\"Bluetooth scan failed (" + errorCode + ")\"}");
        }
    };

    private static int parseHeartRateBpm(byte[] data) {
        if (data == null || data.length < 2) return -1;
        int flags = data[0] & 0xFF;
        boolean is16Bit = (flags & 0x01) != 0;
        boolean contactSupported = (flags & 0x04) != 0;
        boolean contactDetected = (flags & 0x02) != 0;
        if (contactSupported && !contactDetected) return -1;
        int bpm;
        if (is16Bit) {
            if (data.length < 3) return -1;
            bpm = (data[1] & 0xFF) | ((data[2] & 0xFF) << 8);
        } else {
            bpm = data[1] & 0xFF;
        }
        return bpm > 0 ? bpm : -1;
    }

    private void handleHrPacket(BluetoothGattCharacteristic characteristic, byte[] data) {
        if (characteristic == null || !UUID_HR_CHAR.equals(characteristic.getUuid())) return;
        if (data == null || data.length < 2) return;
        int bpm = parseHeartRateBpm(data);
        CardioForegroundService.updateNativePulse(bpm);
        String b64 = Base64.encodeToString(data, Base64.NO_WRAP);
        if (isInBackground) {
            CardioForegroundService.recordBlePacket(System.currentTimeMillis(), b64);
        }
        emitBle("{\"packet\":\"" + b64 + "\"}");
    }

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onConnectionStateChange(BluetoothGatt gatt, int status, int newState) {
            if (gatt != bluetoothGatt) return;
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                String name = gatt.getDevice() != null && gatt.getDevice().getName() != null
                        ? gatt.getDevice().getName() : "Heart rate monitor";
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("status", "connected");
                    obj.put("deviceName", name);
                    emitBle(obj.toString());
                } catch (Exception e) {
                    emitBle("{\"status\":\"connected\",\"deviceName\":\"Heart rate monitor\"}");
                }
                gatt.discoverServices();
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                CardioForegroundService.updateNativePulse(-1);
                emitBle("{\"status\":\"reconnecting\"}");
            }
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onServicesDiscovered(BluetoothGatt gatt, int status) {
            if (gatt != bluetoothGatt || status != BluetoothGatt.GATT_SUCCESS) return;
            BluetoothGattService svc = gatt.getService(UUID_HR_SERVICE);
            if (svc == null) return;
            BluetoothGattCharacteristic ch = svc.getCharacteristic(UUID_HR_CHAR);
            if (ch == null) return;
            gatt.setCharacteristicNotification(ch, true);
            BluetoothGattDescriptor desc = ch.getDescriptor(UUID_CCCD);
            if (desc != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    gatt.writeDescriptor(desc, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                } else {
                    desc.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                    gatt.writeDescriptor(desc);
                }
            }
        }

        @Override
        public void onCharacteristicChanged(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic) {
            if (gatt != bluetoothGatt) return;
            handleHrPacket(characteristic, characteristic.getValue());
        }

        @Override
        public void onCharacteristicChanged(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic, byte[] value) {
            if (gatt != bluetoothGatt) return;
            handleHrPacket(characteristic, value);
        }
    };

    private void emitBle(final String json) {
        if (json == null) return;
        final String safeJson = json.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        mainHandler.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript("window.__onNativeBle && window.__onNativeBle(" + safeJson + ");", null);
            }
        });
    }

    @SuppressLint("MissingPermission")
    private void stopBikeScanSafe() {
        if (bikeScanning && bikeScanner != null) {
            try { bikeScanner.stopScan(bikeScanCallback); } catch (Exception ignored) {}
        }
        bikeScanning = false;
    }

    @SuppressLint("MissingPermission")
    private void closeBikeGattSafe() {
        stopBikeScanSafe();
        synchronized (bikeOpQueue) {
            bikeOpQueue.clear();
            bikeOpInFlight = false;
        }
        if (bikeGatt != null) {
            try {
                bikeGatt.disconnect();
                bikeGatt.close();
            } catch (Exception ignored) {}
            bikeGatt = null;
        }
    }

    private void enqueueBikeOp(Runnable op) {
        synchronized (bikeOpQueue) {
            bikeOpQueue.add(op);
            if (!bikeOpInFlight) {
                runNextBikeOpLocked();
            }
        }
    }

    private void finishBikeOp() {
        synchronized (bikeOpQueue) {
            bikeOpInFlight = false;
            runNextBikeOpLocked();
        }
    }

    private void runNextBikeOpLocked() {
        Runnable next = bikeOpQueue.poll();
        if (next == null) {
            bikeOpInFlight = false;
            return;
        }
        bikeOpInFlight = true;
        mainHandler.post(() -> {
            try {
                next.run();
            } catch (Exception e) {
                finishBikeOp();
            }
        });
    }

    @SuppressLint("MissingPermission")
    private void showBikeDevicePicker() {
        if (!bikeScanning) return;
        stopBikeScanSafe();
        final List<BluetoothDevice> devices;
        synchronized (discoveredBikeDevices) {
            devices = new ArrayList<>(discoveredBikeDevices.values());
        }
        if (devices.isEmpty()) {
            emitBikeBle("{\"status\":\"error\",\"error\":\"" + (bikeScanAll ? "No Bluetooth devices found nearby" : "No FTMS bike found nearby") + "\"}");
            return;
        }
        final String[] labels = new String[devices.size()];
        for (int i = 0; i < devices.size(); i++) {
            BluetoothDevice d = devices.get(i);
            String name = d.getName();
            if (name == null || name.trim().isEmpty()) name = "BLE device";
            String addr = d.getAddress();
            String suffix = (addr != null && addr.length() >= 5) ? " (" + addr.substring(addr.length() - 5) + ")" : "";
            labels[i] = name + suffix;
        }
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) {
                emitBikeBle("{\"status\":\"idle\"}");
                return;
            }
            if (bikePickerDialog != null && bikePickerDialog.isShowing()) {
                try { bikePickerDialog.dismiss(); } catch (Exception ignored) {}
            }
            bikePickerDialog = new AlertDialog.Builder(MainActivity.this)
                    .setTitle("Välj träningscykel / Select smart bike")
                    .setItems(labels, (dialog, which) -> {
                        if (which >= 0 && which < devices.size()) {
                            BluetoothDevice selected = devices.get(which);
                            closeBikeGattSafe();
                            bikeGatt = selected.connectGatt(MainActivity.this, false, bikeGattCallback);
                        }
                    })
                    .setNegativeButton(android.R.string.cancel, (dialog, which) -> emitBikeBle("{\"status\":\"idle\"}"))
                    .setOnCancelListener(dialog -> emitBikeBle("{\"status\":\"idle\"}"))
                    .show();
        });
    }

    private final ScanCallback bikeScanCallback = new ScanCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onScanResult(int callbackType, ScanResult result) {
            if (!bikeScanning) return;
            BluetoothDevice device = result.getDevice();
            if (device == null) return;
            String addr = device.getAddress();
            if (addr == null) return;
            if (bikeScanAll) {
                String name = device.getName();
                if (name == null || name.trim().isEmpty()) return;
            }
            boolean shouldSchedule = false;
            synchronized (discoveredBikeDevices) {
                discoveredBikeDevices.put(addr, device);
                if (!bikePickerScheduled) {
                    bikePickerScheduled = true;
                    shouldSchedule = true;
                }
            }
            if (shouldSchedule) {
                mainHandler.postDelayed(() -> showBikeDevicePicker(), 2200);
            }
        }
    };

    private void emitBikePacketEvent(String eventName, byte[] data) {
        if (data == null || data.length == 0) return;
        try {
            JSONObject obj = new JSONObject();
            obj.put("event", eventName);
            obj.put("packet", Base64.encodeToString(data, Base64.NO_WRAP));
            emitBikeBle(obj.toString());
        } catch (Exception ignored) {}
    }

    private void handleBikeCharacteristicValue(BluetoothGattCharacteristic ch, byte[] data) {
        if (ch == null || data == null) return;
        UUID uuid = ch.getUuid();
        if (UUID_FTMS_BIKE_DATA.equals(uuid)) {
            emitBikePacketEvent("bike_data", data);
        } else if (UUID_FTMS_CONTROL.equals(uuid)) {
            emitBikePacketEvent("control_response", data);
        } else if (UUID_FTMS_FEATURE.equals(uuid)) {
            emitBikePacketEvent("feature", data);
        } else if (UUID_FTMS_RES_RANGE.equals(uuid)) {
            emitBikePacketEvent("resistance_range", data);
        } else if (UUID_FTMS_POW_RANGE.equals(uuid)) {
            emitBikePacketEvent("power_range", data);
        }
    }

    @SuppressLint("MissingPermission")
    private void enqueueBikeRead(BluetoothGatt gatt, BluetoothGattService svc, UUID charUuid) {
        BluetoothGattCharacteristic ch = svc.getCharacteristic(charUuid);
        if (ch == null) return;
        enqueueBikeOp(() -> {
            if (!gatt.readCharacteristic(ch)) {
                finishBikeOp();
            }
        });
    }

    @SuppressLint("MissingPermission")
    private void enqueueBikeSubscribe(BluetoothGatt gatt, BluetoothGattService svc, UUID charUuid, boolean indicate) {
        BluetoothGattCharacteristic ch = svc.getCharacteristic(charUuid);
        if (ch == null) return;
        enqueueBikeOp(() -> {
            gatt.setCharacteristicNotification(ch, true);
            BluetoothGattDescriptor desc = ch.getDescriptor(UUID_CCCD);
            if (desc == null) {
                finishBikeOp();
                return;
            }
            byte[] val = indicate ? BluetoothGattDescriptor.ENABLE_INDICATION_VALUE : BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE;
            boolean ok;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ok = gatt.writeDescriptor(desc, val) == BluetoothStatusCodes.SUCCESS;
            } else {
                desc.setValue(val);
                ok = gatt.writeDescriptor(desc);
            }
            if (!ok) {
                finishBikeOp();
            }
        });
    }

    private final BluetoothGattCallback bikeGattCallback = new BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onConnectionStateChange(BluetoothGatt gatt, int status, int newState) {
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                String name = gatt.getDevice() != null && gatt.getDevice().getName() != null
                        ? gatt.getDevice().getName() : "Smart bike";
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("status", "connected");
                    obj.put("deviceName", name);
                    emitBikeBle(obj.toString());
                } catch (Exception e) {
                    emitBikeBle("{\"status\":\"connected\",\"deviceName\":\"Smart bike\"}");
                }
                gatt.discoverServices();
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                synchronized (bikeOpQueue) {
                    bikeOpQueue.clear();
                    bikeOpInFlight = false;
                }
                if (bikeGatt == gatt) {
                    try { gatt.close(); } catch (Exception ignored) {}
                    bikeGatt = null;
                }
                emitBikeBle("{\"status\":\"idle\",\"error\":\"Bike disconnected\"}");
            }
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onServicesDiscovered(BluetoothGatt gatt, int status) {
            if (status != BluetoothGatt.GATT_SUCCESS) {
                emitBikeBle("{\"status\":\"error\",\"error\":\"Service discovery failed\"}");
                return;
            }
            try {
                JSONArray servicesArr = new JSONArray();
                List<BluetoothGattService> services = gatt.getServices();
                if (services != null) {
                    for (BluetoothGattService s : services) {
                        JSONObject sObj = new JSONObject();
                        sObj.put("uuid", s.getUuid().toString().toLowerCase(Locale.ROOT));
                        JSONArray chArr = new JSONArray();
                        List<BluetoothGattCharacteristic> chars = s.getCharacteristics();
                        if (chars != null) {
                            for (BluetoothGattCharacteristic c : chars) {
                                chArr.put(c.getUuid().toString().toLowerCase(Locale.ROOT));
                            }
                        }
                        sObj.put("characteristics", chArr);
                        servicesArr.put(sObj);
                    }
                }
                JSONObject evt = new JSONObject();
                evt.put("event", "services");
                evt.put("services", servicesArr);
                emitBikeBle(evt.toString());
            } catch (Exception ignored) {}

            BluetoothGattService ftms = gatt.getService(UUID_FTMS_SERVICE);
            if (ftms != null) {
                enqueueBikeRead(gatt, ftms, UUID_FTMS_FEATURE);
                enqueueBikeRead(gatt, ftms, UUID_FTMS_RES_RANGE);
                enqueueBikeRead(gatt, ftms, UUID_FTMS_POW_RANGE);
                enqueueBikeSubscribe(gatt, ftms, UUID_FTMS_BIKE_DATA, false);
                enqueueBikeSubscribe(gatt, ftms, UUID_FTMS_CONTROL, true);
            }
        }

        @Override
        public void onCharacteristicRead(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic, int status) {
            if (status == BluetoothGatt.GATT_SUCCESS) {
                handleBikeCharacteristicValue(characteristic, characteristic.getValue());
            }
            finishBikeOp();
        }

        @Override
        public void onCharacteristicRead(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic, byte[] value, int status) {
            if (status == BluetoothGatt.GATT_SUCCESS) {
                handleBikeCharacteristicValue(characteristic, value);
            }
            finishBikeOp();
        }

        @Override
        public void onDescriptorWrite(BluetoothGatt gatt, BluetoothGattDescriptor descriptor, int status) {
            finishBikeOp();
        }

        @Override
        public void onCharacteristicWrite(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic, int status) {
            finishBikeOp();
        }

        @Override
        public void onCharacteristicChanged(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic) {
            handleBikeCharacteristicValue(characteristic, characteristic.getValue());
        }

        @Override
        public void onCharacteristicChanged(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic, byte[] value) {
            handleBikeCharacteristicValue(characteristic, value);
        }
    };

    private void emitBikeBle(final String json) {
        if (json == null) return;
        final String safeJson = json.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        mainHandler.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript("window.__onNativeBikeBle && window.__onNativeBikeBle(" + safeJson + ");", null);
            }
        });
    }
}
