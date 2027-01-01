# Tnote v1.0

Tnote’s first GitHub release is a local-first trading journal for Windows and Android, with source and a development bundle for iOS. The app displays build version `1.0.0`.

## Highlights

- Log trades with notes, screenshots, and strategy checklists. The instrument picker includes popular symbols and lets you save your own.
- Review realized P&L in day, week, month, and year views, including an annual heatmap.
- Compare strategy versions, import broker history, and replay imported candles. Windows also offers Excel and compatible MT4/MT5 HTML imports and PDF reporting.
- Start offline with an empty journal. Use Simple or Advanced mode and choose a dark, light, or system theme.
- Export portable `.tnote` backups, save Windows backups automatically to a Google Drive folder, or share mobile backups to Drive.

## Release files

| File | Purpose |
| --- | --- |
| `Tnote-1.0.0-windows-x64.exe` | Unsigned Windows x64 installer |
| `Tnote-1.0.0-android.apk` | Development-signed Android 7+ APK, arm64-v8a and x86_64 |
| `Tnote-1.0.0-source.zip` | Source and build instructions |
| `Tnote-1.0.0-ios-bundle.zip` | iOS development bundle; it is not an installable app |
| `SHA256SUMS.txt` | Checksums for the four downloads |

## Upgrading from 0.2.3

The app identifiers and SQLite schema are unchanged. Export a `.tnote` backup before upgrading. On Android, an in-place update requires a matching signing certificate; if Android rejects the upgrade, keep your current installation until you have a verified backup.

## Release limits

- The downloads support local use without Google sign-in. Private two-way Drive sync requires publisher OAuth registration and was tested with simulated Drive, not live Google accounts.
- The Windows installer is unsigned and Android uses development signing. No signed iOS app is included.
- SQLite databases and `.tnote` backups are unencrypted. Only save copies to folders you trust.
- Current dependency advisories and live-sync validation requirements are documented in [CLOUD.md](CLOUD.md#verification-and-gaps).
