# Hubris — Web + Android build

## Web build / Vercel

- Build command: `npm install && npm run build`
- Output directory: `dist`
- Framework preset: Vite

## Android APK with GitHub Actions

1. Upload/push this project to a GitHub repository (keep the `.github/workflows/android-apk.yml` file).
2. Open the repository's **Actions** tab.
3. Select **Build Android APK** and choose **Run workflow**. It also runs on pushes to `main` or `master`.
4. Open the completed workflow run and download the `hubris-android-debug-apk` artifact. Extract it to get `app-debug.apk`.

The workflow installs dependencies, builds the Vite game, adds/synchronizes the Capacitor Android project, and builds a debug APK. This is an installable testing APK, not a Play Store-signed release.

## App identity

- App name: Hubris
- Android application ID: `com.devkazzu.hubris`
