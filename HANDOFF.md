# Handoff

For whoever continues this project, person or AI. State on 27 December 2026, version 1.7.0.
Tick items off here as they are done.

## Start here

- The app is `web/` (React). `android/` is a WebView shell with the web build inside the APK.
- The backend is `supabase/migrations/`: one function, `public.api(method, path, body)`, holds all rules.
- `server/` is the previous Express backend. The app does not use its API. Do not add features there.
- Text in the app is English.

## Open: needs access to an account

Work through these in order. The code for all of them is already on `main`.

- [ ] **1. Update the live database. Do this before anyone installs 1.4.x:** its new screens fail without it.
  - Project `wtyrfguedysnuawqgnit`. Pending when this was written: `20261227000000_sessions_and_safety`,
    `20261227000001_avatars`, `20261229000000_candidates_active_match` and `20261229000001_crew_links`. They only add to the schema; older apps keep working.
  - Check first whether they were applied by hand since:
    `select version from supabase_migrations.schema_migrations order by 1;`
  - Either run the **Update database** workflow on `main` (`.github/workflows/database.yml`). It needs
    the `DATABASE_URL` secret with the **Session pooler** address; the direct `@db.` address does not
    work from GitHub. The secret exists, but nobody has confirmed its value.
  - Or run `DATABASE_URL=... python3 scripts/supabase-apply.py`. It skips what is already recorded.
  - Do not paste the migration files into the SQL editor without also recording their versions.
  - Done when: the query above lists all four versions.
- [ ] **2. Reset-password e-mail.** Supabase → Authentication → Email Templates → Reset Password: add
  `{{ .Token }}`. Text and details: `docs/supabase/PASSWORD-RESET.md`. Without it Android users cannot
  reset their password.
  - Done when: a reset with the e-mailed code works in the app.
- [ ] **3. E-mail delivery.** Set up custom SMTP in Supabase. The built-in sender is meant for testing.
- [ ] **4. Test the live project** with `scripts/supabase-smoke.py`. It creates throwaway accounts and
  deletes them. Its output can contain data of real users: run it locally, not in public Actions logs.
- [ ] **5. Test on a real Android phone.** Never done for 1.4.x. Check: photo upload, "Use my location",
  back button, keyboard in chat, system bars on Android 15+, launcher icon.
- [ ] **6. First admin.** `update public.profiles set is_admin = true where nickname = '...';`
  The moderation queue is then under Profile → Settings.

## Open: needs a decision or an account from the owner

- [ ] **Contact e-mail** for `web/src/pages/PrivacyPage.tsx`. Terms and Privacy are drafts and need legal review.
- [ ] **Web hosting.** The site is not hosted. The deploy workflow only builds an image until the
  `SSH_*` secrets exist. Then set the Supabase Site URL and redirect URL (see item 2's document).
- [ ] **Push notifications.** Needs a Firebase project. Today notifications show only while the app is
  open. Rows are written by `app.notify()`; the texts are in `web/src/pages/NotificationsPage.tsx`.
- [ ] **Signing key.** The owner has the release key. Its four `KEYSTORE_*`/`KEY_*` secrets must be in the
  repository settings before GitHub can publish a version. Every release needs this same key: with
  another one, installed apps cannot update. Never commit it.
- [ ] **Legal review.** The terms limit liability (`TermsPage.tsx`), but how far that holds depends on
  local law. Raise `TERMS_VERSION` in `web/src/terms.ts` when users must accept again.
- [ ] **Play Store.** Needs a developer account. Google does not allow apps to update themselves: remove
  `Updater.java` and the `REQUEST_INSTALL_PACKAGES` permission from that build. The workflow builds APKs; Play needs an app bundle (`gradle bundleRelease`).
  Also needs a public account-deletion page.

## Open: code

- [ ] Session reminders (for example with `pg_cron`), best together with push.
- [ ] Organizer verification. The badge says "Organizer" because nobody checks it.
- [ ] Women-only visibility, map view, live chat instead of polling every 5 seconds.
- [ ] Decide whether `server/` can go. It still serves the web files in the Docker image. It carries the
  one remaining `npm audit` finding (`zod`, fixed in version 4).
- [ ] `dist/fight-finder-debug-1.1.0.apk` is an outdated build that can be removed.

## Rules for changes

- Never edit a migration that is on `main`; add a new file. Add routes there, with a
  test in `supabase/tests/test_api.py`.
- Clients must not get direct table access. Never return e-mail, birth date or coordinates of others.
- Feedback stays hidden until three different partners have answered.
- The gloves are drawn once, in `web/src/artwork.json`. After a change run `scripts/generate-icons.py`
  and `scripts/generate-loading.py`. Never edit the generated icons by hand: Android vectors are not SVG.
- The punch animation exists twice: `PunchLoader` (web) and `scripts/generate-loading.py` (native Android). Change both.
- After visible changes, retake the README screenshots with `scripts/screenshots.py`.
- To release: raise `versionCode` and `versionName` in `android/app/build.gradle` and add a section for
  that version to `CHANGELOG.md`, written for users: the app shows it. After the merge to `main` GitHub
  publishes the release, and installed apps offer it. Update the live database first if it is needed.
- `public.api()` is a chain: the newest migration handles its routes and passes the rest to `app.api_v2()`,
  which passes the rest to `app.core_api()`.
- Never commit passwords, keys or `DATABASE_URL`. This repository and its Actions logs are public.
- Pull before you start and push through a pull request: more than one agent works here, and a direct
  push once left merge conflict markers on `main`.

## Checks before merging

```bash
npm ci && npm run lint && npm run typecheck && npm test -w web && npm run build
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost/postgres pytest supabase/tests
npm run build:android -w web && cd android && gradle -PpwaUrl=https://wtyrfguedysnuawqgnit.supabase.co assembleDebug lintDebug
```

CI runs the first two; the Android workflow builds the APK. Tested so far: the backend on PostgreSQL
and a two-user browser run against it. Not tested: the live project, Storage uploads, real devices.
