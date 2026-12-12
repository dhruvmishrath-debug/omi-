# Omi Companion status

| Feature | Status | What is verified or remains |
| --- | --- | --- |
| Mac Omi app | Built and opened | The macOS Xcode Debug build succeeds. Settings visibly show phone typing/search sharing, screen sharing, QR pairing, and Android wireless mirroring controls. |
| Android companion | Release APK built, installed, launched | The Expo standalone APK built successfully and installed on a Samsung SM-M176B. Android reported the app process running after launch. The current device connection is USB ADB, so Wi-Fi pairing and the on-screen keyboard layout were not visually verified on the handset. |
| iOS companion | Simulator build available | React Native app supports iOS and Android. A physical iPhone build requires signing and a device. |
| Chat and history | Local host integration implemented | The phone companion can load chats and send prompts through the paired host. If Ollama is stopped, the host attempts to open Ollama and retry once. Pairing uses a local key; there is no cloud account or cross-network sync service. |
| Live typing and searches | Implemented; native UI path visible | The Mac has a setting to share phone drafts and searches and a Phone activity area. A real Wi-Fi paired draft/search exchange has not been verified in this run. |
| Mac screen and cursor | Implemented; opt-in | The host can expose primary-screen capture and pointer/keyboard actions when started with `--screen` and macOS permissions are granted. The setting is off by default. Live phone-to-Mac control was not verified in this run. |
| Android screen on Mac | Wireless-debug UI implemented | The Mac settings accept Android Wireless debugging pairing and connection addresses and open scrcpy. This run did not complete a wireless pairing; the phone was available over USB ADB. |
| Windows | Browser desktop preview | The Windows launcher and browser preview are present. This is not a native Windows desktop application, and Windows screen control still needs testing on a Windows machine. |

The companion can use a locally hosted Ollama model. Screen capture and desktop input require explicit local permissions. The Mac host and phone must be paired on the same trusted network for QR pairing; this project does not provide user accounts or cloud chat synchronization.

Latest verification: macOS Debug build succeeded; Expo TypeScript check passed; Android release APK installed and launched on the Samsung; companion host unit tests passed (8 tests, 3 skipped). React Native Jest passed: 47 tests across 3 suites.
