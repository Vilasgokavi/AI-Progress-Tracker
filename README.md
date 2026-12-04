# ProgressFlow

ProgressFlow is a mobile-friendly tracker for repeating checklists, rest days, goals, habits, and focus sessions. Sign up or log in from a browser or the Android APK. Workspaces sync through Supabase.

## Run locally

Use Node.js 22 or later and npm.

```sh
npm ci
npm run dev
```

Set up Supabase as described below, then open the URL Vite prints and choose **Sign up** or **Log in**. Run `npm run build` and `npm run preview` to preview the production frontend.

## Connect Supabase

1. Create a Supabase project and apply the SQL in [supabase/migrations](supabase/migrations) in filename order. For an existing ProgressFlow database, apply pending migrations. You can also run `supabase db push` against a linked project.
2. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` to your project URL and `VITE_SUPABASE_ANON_KEY` to its publishable key or legacy anon key. Use the public browser key here. Keep administrative credentials server-side.
3. Enable the Email provider and **Confirm email** in Supabase Auth, then configure the [signup code email](#configure-the-signup-code-email). Under **Authentication → URL Configuration**, set **Site URL** to your production origin. Add `https://YOUR-VERCEL-DOMAIN/login` for confirmation links already in circulation and `https://YOUR-VERCEL-DOMAIN/?recover=1` for password resets to **Redirect URLs**. For local development add `http://localhost:5173/login` and `http://localhost:5173/?recover=1`.
4. Restart Vite or rebuild. Create an account at `/signup`, enter the emailed code, and verify that password login works at `/login`. Use **Settings → Workspace data → Restore from JSON** to bring existing local history into the signed-in workspace.

Email and password use Supabase Auth. Row-level policies scope each table to the authenticated owner. Composite foreign keys enforce ownership of parent records. Private Realtime broadcasts announce workspace changes, and the client reloads scoped rows. User accounts originate in `auth.users`. The `profiles` row stores the editable display name and reminder preferences.

### Sync and recovery

Use the same account on Android and the web. Open workspaces catch up on reconnect and periodically while visible, even when a live update is missed. Use **Settings → Workspace data** to see the last cloud sync and any checklist changes waiting on this device. Daily Tracker checkmarks are saved locally before sending and retried when the device reconnects. A checkmark that conflicts with the latest checklist or rest-day rules stays visible for review. Workspace totals use confirmed cloud records.

Settings can export the current workspace, the first non-empty synced copy of the day, and the most recent copy from before a deletion on this device. Recovery copies use browser storage and are cleared on sign-out. Export a copy to keep it separately. The import tool adds missing records without replacing current rows.

For a database-wide recovery copy independent of any device, configure backups for your Supabase project. Check **Database → Backups** for your plan's retention. For Free projects, store regular Supabase CLI dumps in a separate private location and periodically test a restore. [Supabase backup documentation](https://supabase.com/docs/guides/platform/backups)

### Configure the signup code email

In your Supabase project, go to **Authentication → Email Templates → Confirm signup**. Use **Your ProgressFlow verification code** as the subject and paste this HTML into the message body. Keep the OTP length at six digits.

```html
<p>Your ProgressFlow verification code is <strong>{{ .Token }}</strong>.</p>
<p>Enter it on the signup page to finish creating your account.</p>
```

Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) in Supabase before opening signup to the public. The built-in sender only delivers to project team addresses. No additional Vercel API key is required.

### Configure the password reset code email

In your Supabase project, go to **Authentication → Emails → Reset password → Source**. Set the subject to **Your ProgressFlow password reset code** and paste this HTML into the message body.

```html
<p>Your ProgressFlow password reset code is <strong>{{ .Token }}</strong>.</p>
<p>Return to ProgressFlow and enter this code to choose a new password.</p>
```

Keep the OTP length at six digits. Test by clicking **Forgot your password?** on the login page, requesting a code, entering it, and setting a new password. After saving, sign in with the new password.

## Publish on GitHub and Vercel

1. Push this directory to a GitHub repository. The project uses the MIT license.
2. In Vercel, **Add New → Project** and import the repository. Keep the **Vite** framework preset, build command `npm run build`, and output directory `dist`.
3. The Vercel Supabase integration supplies the project URL and publishable key automatically. For manual setup, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under **Settings → Environment Variables** for Production. Use the publishable key in that field. Set `GEMINI_API_KEY` separately as a secret if using AI reviews. Set `VITE_GITHUB_REPOSITORY` to `owner/repository` to show a GitHub source link.
4. Deploy the site, then configure the production redirect URLs in Supabase Auth as described above. Open `/signup` and `/login` on your Vercel domain. Verify email confirmation, login, and password reset on that domain.

## Build and publish an Android APK

The Android app opens the hosted workspace in its own window. Sign in to the same account to sync your progress. Workspace exports and backup restores use Android’s document picker. APKs support Android 6.0 and later.

Turn on **Settings → Android notifications** in the installed app and select **Send test notification** to check phone delivery. Finishing today's checklist triggers a celebration. Planned rest days can notify around 9 a.m. and unfinished checklists around 7 p.m. in the phone's local time, even with the app closed. The evening reminder uses same-day synced counts. For scheduled checklists over the next seven days, a general reminder can appear when the phone hasn't synced that day. If Gemini is configured, it can supply encouragement without receiving checklist data. The app supplies the checkmark counts and day status.

### Release through GitHub

1. In the repository’s **Settings → Secrets and variables → Actions**, set the repository variable `PROGRESSFLOW_ANDROID_URL` to the production HTTPS origin.
2. Create and retain an Android release signing keystore. Add its Base64-encoded contents as the `ANDROID_KEYSTORE_B64` GitHub secret. Set `ANDROID_KEY_ALIAS`, `ANDROID_STORE_PASSWORD`, and `ANDROID_KEY_PASSWORD` as secrets. Reuse the same signing key for future releases so Android can install updates.
3. Run **Actions → Android release → Run workflow** with a version tag such as `v1.0.0`. The workflow builds, signs, verifies, and publishes `progressflow.apk` to GitHub Releases.
4. Set `VITE_ANDROID_APK_URL` on Vercel to `https://github.com/OWNER/REPOSITORY/releases/latest/download/progressflow.apk` and redeploy. The **Download app now** page then links to that APK.

### Build locally

Install JDK 17 or later and the Android SDK with platform 35 and build-tools 35.0.0. Set `JAVA_HOME` and `ANDROID_HOME` to those installations. Set `ANDROID_KEYSTORE` to the keystore filename and supply the three signing values above in your shell. Set `PROGRESSFLOW_ANDROID_URL` to preconfigure the launcher. Leaving that variable blank lets the installer enter the site address on the first launch.

```sh
npm run build:android -- .android-build/progressflow.apk
```

ProgressFlow's Vercel deployment serves its signed APK directly from `public/downloads/progressflow.apk`. To update the bundled download, rebuild with the same signing key and a higher `APK_VERSION_CODE`, replace that file, and deploy. Keep preview and release signing keys separate.

## AI weekly review

Set `GEMINI_API_KEY` as a Vercel runtime secret to enable this feature. The server verifies a Supabase session and allows one request per signed-in account per minute. Only completion counts go to Gemini. Task titles are looked up in the browser.

A production service worker caches the app shell and build assets. Authenticated workspaces can display previously loaded data when connectivity drops. Server writes require a connection. Private-workspace data is cached per account in the browser and cleared on sign-out. If this browser has a workspace from an earlier release, sign in and use **Settings → Workspace data → Export previous browser workspace**, then restore the JSON to your account.

Calendar reminders appear in the in-app notification center. Browser PDF export opens the print dialog with a report layout. Select **Save as PDF** as the print destination. CSV export downloads a spreadsheet-compatible report. In Settings, export or restore workspace JSON. Restore previews missing records and keeps current versions of matching records.

## Code layout

- `src/model.ts` and `src/daily-progress.ts` define workspace records and progress calculations.
- `src/store.tsx` contains the Supabase client, workspace provider, cache, and mutations.
- `src/ui.tsx` contains shared, shadcn-style primitives, including accessible Radix dialogs.
- The remaining `src/` modules contain the page-level features and responsive design system.
- `supabase/migrations/` contains the PostgreSQL schema, indexes, constraints, and access policies.
- `api/` contains the Vercel weekly review endpoint.
- `android/` and `scripts/build-android.mjs` contain the launcher and signing build.
