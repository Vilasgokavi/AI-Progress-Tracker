package org.progressflow.mobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final int forest = Color.rgb(45, 89, 65);
    private static final int paper = Color.rgb(244, 245, 239);
    private EditText address;

    @Override
    public void onCreate(Bundle previousState) {
        super.onCreate(previousState);
        ScrollView viewport = new ScrollView(this);
        viewport.setBackgroundColor(paper);
        viewport.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(24), dp(40), dp(24), dp(24));
        viewport.addView(panel);

        TextView title = new TextView(this);
        title.setText("ProgressFlow");
        title.setTextSize(32);
        title.setTextColor(forest);
        panel.addView(title);

        TextView description = new TextView(this);
        description.setText("Open your hosted workspace. Log in there to sync your progress.");
        description.setTextSize(16);
        LinearLayout.LayoutParams space = row();
        space.setMargins(0, dp(10), 0, dp(16));
        panel.addView(description, space);

        address = new EditText(this);
        address.setId(1);
        address.setSingleLine(true);
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setHint("https://your-progressflow.vercel.app");
        address.setContentDescription("ProgressFlow site address");
        panel.addView(address, row());

        Button launch = new Button(this);
        launch.setAllCaps(false);
        launch.setText("Open ProgressFlow");
        launch.setMinHeight(dp(48));
        launch.setOnClickListener(view -> openAddress());
        panel.addView(launch, row());
        setContentView(viewport);
        viewport.requestApplyInsets();

        String site = getPreferences(MODE_PRIVATE).getString("site", BuildSettings.WEB_URL);
        address.setText(site);
        if (previousState == null && site != null && !site.isEmpty()) openAddress();
    }

    private void openAddress() {
        String site = httpsOrigin(address.getText().toString());
        if (site == null) {
            address.setError("Enter the HTTPS address of your ProgressFlow site.");
            return;
        }
        Intent browser = new Intent(Intent.ACTION_VIEW, Uri.parse(site));
        Bundle customTab = new Bundle();
        // Android browsers that support Custom Tabs use this session extra.
        customTab.putBinder("android.support.customtabs.extra.SESSION", null);
        customTab.putInt("android.support.customtabs.extra.TOOLBAR_COLOR", forest);
        browser.putExtras(customTab);
        try {
            startActivity(browser);
            getPreferences(MODE_PRIVATE).edit().putString("site", site).apply();
            address.setText(site);
        } catch (ActivityNotFoundException problem) {
            address.setError("Install an Android browser to open your workspace.");
        }
    }

    static String httpsOrigin(String value) {
        try {
            URI site = new URI(value.trim());
            if (!"https".equalsIgnoreCase(site.getScheme()) || site.getHost() == null ||
                    site.getUserInfo() != null || site.getFragment() != null || site.getQuery() != null ||
                    (site.getPath() != null && !site.getPath().isEmpty() && !"/".equals(site.getPath()))) return null;
            return new URI("https", null, site.getHost().toLowerCase(Locale.ROOT),
                    site.getPort(), "/", null, null).toASCIIString();
        } catch (URISyntaxException problem) {
            return null;
        }
    }

    private LinearLayout.LayoutParams row() {
        return new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    private int dp(int size) {
        return Math.round(size * getResources().getDisplayMetrics().density);
    }
}
