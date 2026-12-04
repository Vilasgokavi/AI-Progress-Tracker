package org.progressflow.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintManager;
import android.provider.Settings;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final int PAPER = Color.rgb(244, 245, 239);
    private static final int SELECT_FILE = 1;
    private static final int SAVE_FILE = 2;
    private static final int NOTIFICATION_PERMISSION = 3;
    private static final int MAX_EXPORT_LENGTH = 10 * 1024 * 1024;
    private WebView workspace;
    private Uri workspaceOrigin;
    private WebMessagePort filePort;
    private ValueCallback<Uri[]> filePicker;
    private String pendingExport;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        String configured = BuildSettings.WEB_URL;
        String site = httpsOrigin(configured.isEmpty()
                ? getPreferences(MODE_PRIVATE).getString("site", "") : configured);
        if (site == null) showAddressForm();
        else openWorkspace(site, state);
    }

    private void showAddressForm() {
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(24), dp(24), dp(24), dp(24));
        TextView title = new TextView(this);
        title.setText("Open your ProgressFlow workspace");
        title.setTextSize(24);
        panel.addView(title);
        EditText address = new EditText(this);
        address.setSingleLine();
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setHint("https://your-progressflow.vercel.app");
        address.setContentDescription("ProgressFlow site address");
        panel.addView(address);
        Button open = new Button(this);
        open.setText("Open workspace");
        open.setOnClickListener(view -> {
            String site = httpsOrigin(address.getText().toString());
            if (site == null) {
                address.setError("Enter the HTTPS address of your ProgressFlow site.");
                return;
            }
            getPreferences(MODE_PRIVATE).edit().putString("site", site).apply();
            openWorkspace(site, null);
        });
        panel.addView(open);
        show(panel);
    }

    private void openWorkspace(String site, Bundle state) {
        workspaceOrigin = Uri.parse(site);
        workspace = new WebView(this);
        workspace.setBackgroundColor(PAPER);
        WebSettings settings = workspace.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        workspace.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (isWorkspace(request.getUrl())) return false;
                if (request.isForMainFrame() && request.hasGesture()) openExternal(request.getUrl());
                return true;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri location = Uri.parse(url);
                if (isWorkspace(location)) return false;
                openExternal(location);
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap icon) {
                closeFilePort();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (isWorkspace(Uri.parse(url))) connectFilePort(view);
            }
        });
        workspace.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams parameters) {
                if (view.getUrl() == null || !isWorkspace(Uri.parse(view.getUrl()))) return false;
                if (filePicker != null) filePicker.onReceiveValue(null);
                filePicker = callback;
                Intent select = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                select.addCategory(Intent.CATEGORY_OPENABLE);
                select.setType("*/*");
                select.putExtra(Intent.EXTRA_MIME_TYPES, new String[] {"application/json", "text/plain"});
                try {
                    startActivityForResult(select, SELECT_FILE);
                } catch (ActivityNotFoundException error) {
                    filePicker = null;
                    callback.onReceiveValue(null);
                    message("A file picker is unavailable on this device.");
                }
                return true;
            }
        });
        workspace.setDownloadListener((url, agent, disposition, mime, size) -> openExternal(Uri.parse(url)));
        show(workspace);
        Bundle webState = state == null ? null : state.getBundle("workspace");
        if (webState == null || workspace.restoreState(webState) == null) workspace.loadUrl(site);
    }

    private void show(View view) {
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(PAPER);
        frame.setOnApplyWindowInsetsListener((layout, insets) -> {
            layout.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        frame.addView(view, new FrameLayout.LayoutParams(-1, -1));
        setContentView(frame);
        frame.requestApplyInsets();
    }

    private void connectFilePort(WebView view) {
        closeFilePort();
        WebMessagePort[] channel = view.createWebMessageChannel();
        filePort = channel[0];
        filePort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override
            public void onMessage(WebMessagePort port, WebMessage message) {
                if (port == filePort && view.getUrl() != null && isWorkspace(Uri.parse(view.getUrl())))
                    handleDocumentAction(message.getData());
            }
        });
        view.postWebMessage(new WebMessage("progressflow:android", new WebMessagePort[] {channel[1]}),
                workspaceOrigin);
        sendNotificationStatus();
    }

    private void closeFilePort() {
        if (filePort != null) {
            filePort.close();
            filePort = null;
        }
    }

    private void handleDocumentAction(String raw) {
        if (raw == null || raw.length() > 2 * MAX_EXPORT_LENGTH) return;
        try {
            JSONObject action = new JSONObject(raw);
            String name = action.optString("action");
            switch (name) {
                case "notifications-toggle":
                    boolean enabled = action.optBoolean("enabled");
                    ProgressNotifications.setEnabled(this, enabled);
                    if (enabled && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(
                            Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS},
                                NOTIFICATION_PERMISSION);
                    }
                    sendNotificationStatus();
                    return;
                case "notification-settings":
                    openNotificationSettings();
                    return;
                case "notifications-status":
                    sendNotificationStatus();
                    return;
                case "notifications-test":
                    sendToWorkspace(new JSONObject().put("type", "notification-test")
                            .put("sent", ProgressNotifications.showTest(this)));
                    sendNotificationStatus();
                    return;
                case "notifications-sync":
                    ProgressNotifications.sync(this, action);
                    sendNotificationStatus();
                    return;
                case "notifications-clear":
                    ProgressNotifications.clear(this);
                    sendNotificationStatus();
                    return;
            }
            if ("print".equals(name)) {
                PrintManager printer = (PrintManager) getSystemService(PRINT_SERVICE);
                if (printer != null) printer.print("ProgressFlow", workspace.createPrintDocumentAdapter("ProgressFlow"), null);
                return;
            }
            if (!"save".equals(name) || pendingExport != null) return;
            String title = action.getString("name");
            String contents = action.getString("text");
            if (!title.matches("progressflow-[a-z0-9-]+\\.(json|csv)")) return;
            if (contents.length() > MAX_EXPORT_LENGTH) {
                message("This export is too large to save in the app.");
                return;
            }
            Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            save.addCategory(Intent.CATEGORY_OPENABLE);
            save.setType(title.endsWith(".json") ? "application/json" : "text/csv");
            save.putExtra(Intent.EXTRA_TITLE, title);
            pendingExport = contents;
            try {
                startActivityForResult(save, SAVE_FILE);
            } catch (ActivityNotFoundException error) {
                pendingExport = null;
                message("A file picker is unavailable on this device.");
            }
        } catch (JSONException ignored) {}
    }

    private void sendNotificationStatus() {
        try {
            sendToWorkspace(new JSONObject()
                    .put("type", "notification-status")
                    .put("enabled", ProgressNotifications.enabled(this))
                    .put("allowed", ProgressNotifications.allowed(this))
                    .put("supportsTest", true)
                    .put("syncedDay", ProgressNotifications.syncedDay(this))
                    .put("nextReminderAt", ProgressNotifications.nextReminder(this)));
        } catch (JSONException ignored) {}
    }

    private void sendToWorkspace(JSONObject message) {
        if (filePort != null) filePort.postMessage(new WebMessage(message.toString()));
    }

    private void openNotificationSettings() {
        Intent settings = Build.VERSION.SDK_INT >= 26
                ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())
                : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", getPackageName(), null));
        try {
            startActivity(settings);
        } catch (ActivityNotFoundException error) {
            message("Open Android settings to manage notifications.");
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        ProgressNotifications.refresh(this);
        sendNotificationStatus();
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request == NOTIFICATION_PERMISSION) {
            ProgressNotifications.refresh(this);
            sendNotificationStatus();
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri file = result == RESULT_OK && data != null ? data.getData() : null;
        boolean selected = file != null && "content".equals(file.getScheme());
        if (request == SELECT_FILE && filePicker != null) {
            ValueCallback<Uri[]> callback = filePicker;
            filePicker = null;
            callback.onReceiveValue(selected ? new Uri[] {file} : null);
        }
        if (request == SAVE_FILE) {
            String text = pendingExport;
            pendingExport = null;
            if (selected && text != null) new Thread(() -> saveDocument(file, text)).start();
        }
    }

    private void saveDocument(Uri file, String text) {
        try (OutputStream stream = getContentResolver().openOutputStream(file)) {
            if (stream == null) throw new IOException("Missing output stream");
            stream.write(text.getBytes(StandardCharsets.UTF_8));
            runOnUiThread(() -> message("File saved."));
        } catch (IOException | SecurityException error) {
            runOnUiThread(() -> message("Could not save the file."));
        }
    }

    private boolean isWorkspace(Uri target) {
        return "https".equalsIgnoreCase(target.getScheme()) && target.getUserInfo() == null
                && workspaceOrigin.getHost().equalsIgnoreCase(target.getHost())
                && httpsPort(workspaceOrigin) == httpsPort(target);
    }

    private static int httpsPort(Uri site) {
        return site.getPort() == -1 ? 443 : site.getPort();
    }

    private void openExternal(Uri target) {
        if (!"https".equalsIgnoreCase(target.getScheme()) || target.getHost() == null
                || target.getUserInfo() != null) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, target));
        } catch (ActivityNotFoundException error) {
            message("No browser is available to open this link.");
        }
    }

    @Override
    public void onBackPressed() {
        if (workspace != null && workspace.canGoBack()) workspace.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (workspace != null) {
            Bundle history = new Bundle();
            workspace.saveState(history);
            state.putBundle("workspace", history);
        }
    }

    @Override
    protected void onDestroy() {
        closeFilePort();
        if (filePicker != null) filePicker.onReceiveValue(null);
        if (workspace != null) {
            if (workspace.getParent() instanceof ViewGroup)
                ((ViewGroup) workspace.getParent()).removeView(workspace);
            workspace.destroy();
        }
        super.onDestroy();
    }

    static String httpsOrigin(String value) {
        try {
            URI site = new URI(value.trim());
            if (!"https".equalsIgnoreCase(site.getScheme()) || site.getHost() == null ||
                    site.getUserInfo() != null || site.getFragment() != null || site.getQuery() != null ||
                    (site.getPath() != null && !site.getPath().isEmpty() && !"/".equals(site.getPath()))) return null;
            return new URI("https", null, site.getHost().toLowerCase(Locale.ROOT),
                    site.getPort(), null, null, null).toASCIIString();
        } catch (URISyntaxException problem) {
            return null;
        }
    }

    private void message(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    private int dp(int size) {
        return Math.round(size * getResources().getDisplayMetrics().density);
    }
}
