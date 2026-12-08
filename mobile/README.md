# Remote Me mobile

The Android and iOS app opens the authenticated MeshCentral interface inside the app. Follow the [gateway setup](../README.md), connect the phone to the owner's Tailscale network, then enter the gateway's HTTPS address, such as `https://remote-me.example-tailnet.ts.net`. Use the root served by Tailscale Serve on port 443. The phone needs a Tailscale rule that permits access to the gateway and a valid certificate for its DNS name.

Sign in to MeshCentral inside the app. The gateway supplies the desktop, power controls, and reconnect behavior. Keep the desktop page open for its reconnect logic to run. The app allows portrait and landscape, remembers the HTTPS address in app settings, and keeps first-party sign-in data in the platform WebView. Use **Изменить адрес** to switch gateways or **Повторить** to retry a failed load. Use **Назад** or Android's system Back to return through WebView history.

The app accepts HTTPS navigation at the selected origin and blocks new windows. Android requires an up-to-date System WebView that supports the AndroidX proxy override. The app waits for the network policy before opening the gateway. The gateway must serve its desktop assets and WebSocket on the same host and port. Use the existing MeshCentral sign-in with its second factor.

## Android APK

Install Node.js 22.22 or later in the Node 22 line, JDK 17, and Android Studio with Android SDK Platform 36 and Platform-Tools. Set `JAVA_HOME` to JDK 17 and configure the SDK for Gradle. Install any Build Tools and NDK versions requested by the generated Gradle project and accept their SDK licenses. Then run from the repository root in PowerShell.

```powershell
cd mobile
npm ci
npm test
npm run typecheck
npx expo prebuild --platform android --no-install
cd android
.\gradlew.bat :app:assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

On macOS or Linux, replace `.\gradlew.bat` with `./gradlew`. The APK is at `mobile/android/app/build/outputs/apk/release/app-release.apk`. The generated Expo template signs this local test APK with its debug key and embeds the app bundle in the release build. It starts without Metro. The local debug key is suitable for testing. A release to other users needs a private production signing key. [Expo local release builds](https://docs.expo.dev/guides/local-app-production/)

## iOS through Xcode

On a Mac, install the same Node version, Xcode 26.2 or newer, and CocoaPods. Open Xcode once to complete setup, add your Apple account, and pair your iPhone with Xcode. On the iPhone, enable Developer Mode if prompted. Run from the repository root.

```sh
cd mobile
npm ci
npm test
npm run typecheck
npx expo prebuild --platform ios
xed ios
```

In Xcode, select the Remote Me app target. Under **Signing & Capabilities**, enable automatic signing and select your team. If Xcode reports that the bundle identifier is unavailable, choose your own `ios.bundleIdentifier` in `app.json` and regenerate the iOS project with `npx expo prebuild --platform ios --clean`. Select the paired iPhone as the run destination. Under **Product → Scheme → Edit Scheme → Run**, set **Build Configuration** to **Release**, then choose **Product → Run** to build, sign, and install with the embedded JS bundle. For a Simulator, select it as the run destination. Physical-device testing with a free Apple Account uses a Personal Team and temporary provisioning. App Store and TestFlight distribution require enrollment in the Apple Developer Program. [Apple distribution and Personal Team details](https://developer.apple.com/support/compare-memberships/)

## Verification

Run the following checks from `mobile/` without a native SDK. The export validates both JavaScript bundles. Android packaging still needs the SDK and JDK, and iOS packaging still needs Xcode.

```sh
npm ci
npm test
npm run typecheck
npx expo export --platform all --output-dir bundle
```

On each installed phone build, connect Tailscale and sign in to the gateway with its second factor. Verify that the desktop renders, keyboard and touch input work, both orientations remain usable, and the power controls are available. Close and reopen the app to confirm the saved address. Use **Изменить адрес** to confirm that an HTTP URL is rejected. Test an offline load, restore Tailscale, and use **Повторить**. Keep the desktop page open during the gateway project's reconnect test.
