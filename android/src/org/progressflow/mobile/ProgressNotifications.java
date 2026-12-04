package org.progressflow.mobile;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class ProgressNotifications extends BroadcastReceiver {
    private static final String CHANNEL = "daily-progress";
    private static final String ALARM = "org.progressflow.mobile.DAILY_PROGRESS";
    private static final int COMPLETE_ID = 31;
    private static final int REST_ID = 32;
    private static final int PENDING_ID = 33;
    private static final int TEST_ID = 34;
    private static final int REST_HOUR = 9;
    private static final int PENDING_HOUR = 19;

    private static SharedPreferences settings(Context context) {
        return context.getSharedPreferences("progress-notifications", Context.MODE_PRIVATE);
    }

    static boolean enabled(Context context) {
        return settings(context).getBoolean("enabled", false);
    }

    static void setEnabled(Context context, boolean value) {
        settings(context).edit().putBoolean("enabled", value).apply();
        if (value) ensureChannel(context);
        else clear(context);
        refresh(context);
    }

    static boolean allowed(Context context) {
        if (Build.VERSION.SDK_INT >= 33
                && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            return false;
        NotificationManager manager = manager(context);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
            if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE)
                return false;
        }
        return Build.VERSION.SDK_INT < 24 || manager.areNotificationsEnabled();
    }

    static String syncedDay(Context context) {
        try {
            return new JSONObject(settings(context).getString("snapshot", "{}")).optString("day");
        } catch (JSONException invalid) {
            return "";
        }
    }

    static long nextReminder(Context context) {
        return settings(context).getLong("next-reminder", 0);
    }

    static void sync(Context context, JSONObject snapshot) {
        if (!enabled(context)) return;
        String owner = snapshot.optString("owner");
        String day = snapshot.optString("day");
        int total = snapshot.optInt("total", -1);
        int completed = snapshot.optInt("completed", -1);
        if (owner.isEmpty() || instant(day, 0) == null || completed < 0 || total < completed) return;
        SharedPreferences preferences = settings(context);
        if (!owner.equals(preferences.getString("owner", ""))) clear(context);
        preferences.edit().putString("owner", owner).putString("snapshot", snapshot.toString()).apply();
        refresh(context);
    }

    static void clear(Context context) {
        settings(context).edit().remove("owner").remove("snapshot").remove("complete")
                .remove("rest").remove("pending").apply();
        schedule(context, 0, false);
        NotificationManager manager = manager(context);
        manager.cancel(COMPLETE_ID);
        manager.cancel(REST_ID);
        manager.cancel(PENDING_ID);
        manager.cancel(TEST_ID);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        refresh(context, true);
    }

    static String alertFor(boolean rest, boolean syncedToday, boolean plannedChecklist,
            int completed, int total, int hour) {
        if (rest) return hour >= REST_HOUR ? "rest" : "";
        if (!syncedToday) return plannedChecklist && hour >= PENDING_HOUR ? "pending" : "";
        if (total == 0) return "";
        if (completed == total) return "complete";
        return hour >= PENDING_HOUR ? "pending" : "";
    }

    static void refresh(Context context) {
        refresh(context, false);
    }

    private static void refresh(Context context, boolean forceSchedule) {
        if (!enabled(context) || !allowed(context)) {
            schedule(context, 0, forceSchedule);
            return;
        }
        SharedPreferences preferences = settings(context);
        String stored = preferences.getString("snapshot", null);
        if (stored == null) return;
        final JSONObject snapshot;
        try {
            snapshot = new JSONObject(stored);
        } catch (JSONException invalid) {
            schedule(context, 0, forceSchedule);
            return;
        }
        Calendar now = Calendar.getInstance();
        String day = dateFormat().format(now.getTime());
        int hour = now.get(Calendar.HOUR_OF_DAY);
        int total = snapshot.optInt("total");
        int completed = snapshot.optInt("completed");
        boolean current = day.equals(snapshot.optString("day"));
        boolean rest = false;
        long next = Long.MAX_VALUE;
        JSONArray restDays = snapshot.optJSONArray("restDays");
        if (restDays != null) {
            for (int i = 0; i < restDays.length(); i++) {
                String date = restDays.optString(i);
                rest |= day.equals(date);
                Long time = instant(date, REST_HOUR);
                if (time != null && time > now.getTimeInMillis()) next = Math.min(next, time);
            }
        }
        if (current && !rest && total > completed && hour < PENDING_HOUR) {
            Long time = instant(day, PENDING_HOUR);
            if (time != null) next = Math.min(next, time);
        }
        JSONArray trackingDays = snapshot.optJSONArray("trackingDays");
        boolean plannedChecklist = false;
        if (trackingDays != null) {
            for (int i = 0; i < trackingDays.length(); i++) {
                String date = trackingDays.optString(i);
                plannedChecklist |= day.equals(date);
                if (date.compareTo(day) < 0 || (date.equals(day) && (current || rest))) continue;
                Long time = instant(date, PENDING_HOUR);
                if (time != null && time > now.getTimeInMillis()) next = Math.min(next, time);
            }
        }
        String alert = alertFor(rest, current, plannedChecklist, completed, total, hour);
        if ("rest".equals(alert) || "complete".equals(alert)) manager(context).cancel(PENDING_ID);
        if (!alert.isEmpty() && !day.equals(preferences.getString(alert, ""))) {
            if (show(context, alert, current ? total - completed : -1, snapshot.optJSONObject("copy")))
                preferences.edit().putString(alert, day).apply();
        }
        schedule(context, next == Long.MAX_VALUE ? 0 : next, forceSchedule);
    }

    static boolean showTest(Context context) {
        return enabled(context) && allowed(context) &&
                post(context, TEST_ID, "ProgressFlow test", "Notifications are enabled on this phone.");
    }

    private static boolean show(Context context, String alert, int remaining, JSONObject copy) {
        int id;
        String title;
        String body;
        String encouragement;
        switch (alert) {
            case "rest":
                id = REST_ID;
                title = "Rest day";
                body = "You planned a rest day today.";
                encouragement = "Enjoy your break.";
                break;
            case "complete":
                id = COMPLETE_ID;
                title = "100% complete";
                body = "You finished today’s checklist.";
                encouragement = "Great work. Keep it going!";
                break;
            default:
                id = PENDING_ID;
                title = "Daily Tracker reminder";
                body = remaining < 0 ? "Open your checklist to see today's progress."
                        : "At your last sync, " + remaining + (remaining == 1 ? " task was left." : " tasks were left.");
                encouragement = remaining < 0 ? "" : "Try checking off one more.";
        }
        String generated = copy == null ? "" : copy.optString(alert).trim();
        boolean genericReminder = remaining < 0 && "pending".equals(alert);
        String text = body + " " + (generated.isEmpty() || generated.length() > 100 || genericReminder
                ? encouragement : generated);
        return post(context, id, title, text.trim());
    }

    private static boolean post(Context context, int id, String title, String text) {
        ensureChannel(context);
        Intent open = new Intent(context, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent launch = PendingIntent.getActivity(context, 7, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context, CHANNEL) : new Notification.Builder(context);
        builder.setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true).setContentIntent(launch).setVisibility(Notification.VISIBILITY_PRIVATE);
        try {
            manager(context).notify(id, builder.build());
            return true;
        } catch (SecurityException unavailable) {
            return false;
        }
    }

    private static SimpleDateFormat dateFormat() {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        format.setLenient(false);
        return format;
    }

    private static Long instant(String date, int hour) {
        if (!date.matches("\\d{4}-\\d{2}-\\d{2}")) return null;
        try {
            Calendar time = Calendar.getInstance();
            time.setTime(dateFormat().parse(date));
            time.set(Calendar.HOUR_OF_DAY, hour);
            return time.getTimeInMillis();
        } catch (ParseException invalid) {
            return null;
        }
    }

    private static NotificationManager manager(Context context) {
        return (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    private static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT >= 26) manager(context).createNotificationChannel(
                new NotificationChannel(CHANNEL, "Daily progress", NotificationManager.IMPORTANCE_DEFAULT));
    }

    private static PendingIntent alarm(Context context) {
        Intent intent = new Intent(context, ProgressNotifications.class).setAction(ALARM);
        return PendingIntent.getBroadcast(context, 8, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void schedule(Context context, long time, boolean force) {
        if (!force && time == nextReminder(context)) return;
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (time > 0) alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, alarm(context));
        else alarmManager.cancel(alarm(context));
        settings(context).edit().putLong("next-reminder", time).apply();
    }
}
