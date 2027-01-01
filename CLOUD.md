# Personal sync: publisher and test guide

## Build boundaries

The root npm workspace is the Electron desktop. `packages/core` contains the shared schemas, decimal math, CSV normalization and synchronous SQLite repository. `packages/sync` contains the Google API transport and synchronization engine. `apps/mobile` is a native React Native UI built with Expo SDK 56. Both platforms use the same SQLite table layout. The plain local journal is separate from Google journals, including when a different person signs in on a shared device.

The publisher needs Google OAuth registrations in a single Cloud project with Drive API v3 and a configured consent screen. No account registration, live secret, private signing certificate or user data ships in source. Production distribution requires appropriate Google approval, signing and privacy disclosures. The following values are **build inputs for the publisher**, never user preferences:

- `TNOTE_GOOGLE_DESKTOP_CLIENT_ID`: installed desktop client, supplied at build time or by the publisher in the process environment of a local evaluation build. Use the same client for subsequent launches. The system browser uses OAuth authorization code with PKCE, random state and a one-use IPv4 loopback redirect on an ephemeral port. The grant is protected by Electron safeStorage on Windows. Only a public client ID is sent with the verifier and refresh requests. Verify that the registered desktop client permits this exchange; if Google requires a client secret for it, sign-in will fail.
- Android: register package `app.tnote.journal` with the exact signing certificate fingerprint. Use `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` for the native Google Sign-In SDK's web client ID. iOS also requires `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and the matching iOS registration for `app.tnote.journal`. Expo prebuild derives the callback scheme from the iOS ID. The SDK manages tokens; SecureStore persists the active subject, accessible on this device. Mobile account switching uses the native chooser, and switching back can require reauthentication. Rebuild the native apps after setting these inputs.
- Requested desktop identity scopes are `openid email`; the native SDK may also request basic profile. The sole Drive scope is `https://www.googleapis.com/auth/drive.appdata`. All Drive file listings use `appDataFolder`, with a subject-specific prefix. Tokens are checked against Google userinfo. No Tnote server, general Drive access or background PC is required. A Google account with an expired grant can still open downloaded records until sign-out.

## Start, sync and restore

In an authorized build, **Sync this journal with Google Drive** shows the authenticated email before copying anything. Tnote checks the local replica and current Drive history before seeding an empty workspace. If another device writes concurrently, ordinary sync conflict rules apply. If a copy uploads only partially, the queue remains in the synced journal and retries. The original local database is kept separately. **Open a Google journal** opens the selected subject without copying. Sign-out forgets credentials; disconnect requests Google revocation. Neither erases local records or Drive history. Use the same Google account to reopen a cached journal.

### Back up a signed-out journal

The Windows folder workflow writes verified, dated `.tnote` snapshots to a dedicated subfolder of the user's selected directory. Tnote validates the folder identity before writing or pruning. It retains seven files recorded by that installation and leaves other files alone. The destination is configured per installation, outside the SQLite journal, and is never imported or synced. An unsaved snapshot is retried while Tnote runs and on reopening the device journal. Drive for desktop owns the actual cloud transfer. The mobile share and document pickers let users save and restore the same backup format without an OAuth registration in Tnote. These files are separate from private Drive app storage.

Schema 1 is upgraded transactionally. SQLite triggers mark changed IDs in the same transaction as financial writes. Connected workspaces append immutable UUID operations, parent revisions and tombstones before commit. Device-only records stay local. The engine first obtains a Drive change token, loads the app-data listing, then uses paginated changes and durable checkpoints. Pushes contain up to 250 operations. Retries may produce redundant immutable files after a lost response; applying a known operation is idempotent. SHA-256 content checks detect corruption. Screenshots are separate content-addressed data URLs.

Concurrent edits of independent fields on the same base can merge. Related financial and strategy-assignment fields are treated as groups. Divergent heads are retained; deletion hides the record during a delete/edit conflict. During other conflicts, totals are provisional and use one deterministic revision. Resolve a conflict by reviewing the saved revisions under Settings. Selecting a version creates a successor referencing both heads. Independent imports of the same external fill ID for one account count once; choose the correct trade in Settings. Without broker IDs, review offline imports manually for duplicates. Parallel definitions with the same version number keep independent IDs and historical assignments. Publish a preferred successor to close the fork. Recent history offers manual reversion for up to 50 operations. Cross-record database constraint failures roll back the entire pull, including its checkpoint.

Automatic sync runs on launch, after edits, on foreground and roughly every three minutes while active. Failures back off up to 15 minutes. OS suspension can delay sync. No background delivery guarantee. The status includes this installation's short device ID, contributing device IDs, pending count, total Drive usage when available, session request count and recent activity. It does not report Google's remaining API budget. Devices without edits may have no entry in the activity history.

The application produces independent SQLite snapshot files containing the versioned operation archive, manifest and processed batch IDs. It verifies database integrity and checksums. Daily automatic backups run during successful sync with data; manual backups and retention are in Settings. New installations replay the newest valid archive and remaining batches. Older backups can be restored only after outstanding local changes have synced. A pre-restore snapshot is taken, and rollback creates new replicated changes. Retention removes old snapshots; immutable history, tombstones and referenced screenshots remain. Deleting an entry is a synchronized logical deletion. To purge all cloud history, remove the app's hidden data through Google Drive's Manage apps settings after disconnecting every device. Keep a verified export first. Local SQLite files and backup files are **unencrypted**. Use device encryption and secure backup storage. Optional end-to-end encryption and cryptographic recovery are not included. The service does not retain recovery keys.

### Native builds

Install dependencies with `npm.cmd ci` from the root. For Android on Windows install Android SDK 36, build tools 36, NDK 28.2.13676358, CMake 3.22.1 and JDK 17. Set `ANDROID_HOME` and `JAVA_HOME`. Run:

```powershell
npm.cmd run typecheck -w @tnote/mobile
Push-Location apps/mobile
npm.cmd pack expo-template-bare-minimum@56.0.38 --silent
npx.cmd expo prebuild --platform android --no-install --template ./expo-template-bare-minimum-56.0.38.tgz
npx.cmd expo export --platform android --platform ios
Pop-Location
powershell -File scripts/android.ps1
```

The Expo template's release variant uses its development signing key. Use a private signing key from secure build storage for production. The local APK targets arm64-v8a and x86_64. On macOS, prebuild `ios` with the same template, install CocoaPods dependencies, configure an Apple development team, then archive the workspace in Xcode. The platform-specific Expo export contains JavaScript bytecode; it cannot be installed on iOS by itself. The native Google module requires a native build, including for development.

### Verification and gaps

`npm test` covers the schema migration, separate SQLite replicas, conflicting changes, concurrent strategy definitions, duplicate fills, interrupted batches, local restart after a lost upload response, Drive HTTP mocks, token errors, damaged screenshots, backup retention, restoration and late events. `npm run e2e` exercises the desktop in an isolated temporary account. On Windows, `python tests/android.py` targets a fresh, disposable Android emulator on port 5572. It installs the APK and creates test data in that emulator. Use a dedicated Google test account to verify consent, refresh after expiry, revocation, account switching, two physical devices going offline, late deletes, quota limits, reinstall and Drive restore before publishing. None of these tests authorizes real Google accounts on its own.

The current workspace audit reports 17 advisories (4 high, 13 moderate) in the Expo dependency tree and SVG parsing dependencies. The application validates imported records with Zod 4; the older Zod copy belongs to the Expo CLI. The mobile charts generate paths from numeric data and do not import user-provided SVG. Review dependency upgrades and repeat native validation before distribution.

Current design fits personal datasets. Records, history and images are processed in memory; individual cloud files are capped at 128 MB and the implementation uses multipart requests, without resumable large-file uploads. Device clocks and timezones should be configured consistently. Mobile is a companion: desktop retains the richest reporting, Excel/HTML adapter, mapping, replay overlays, table management and bulk actions. Read [README.md](README.md) for the trade conventions and other limits.
