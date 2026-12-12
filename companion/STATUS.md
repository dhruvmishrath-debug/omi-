# Omi Companion status

| Feature | Status | What was verified or what remains |
| --- | --- | --- |
| iOS React Native app | Simulator preview | Built and launched with a bundled JavaScript app. Saw the pairing screen on the iPhone simulator. A physical iPhone build requires signing and a device. |
| Android React Native app | JavaScript bundle built | Google’s SDK manager stopped at the Android SDK license. The Platform, Build-Tools and NDK are still absent, so there is no APK yet. ADB found no authorized handset. |
| Pairing and saved chats | Preview verified | The Mac host returned 34 native Omi chats to an authenticated API request. A React Native test exercised pairing, loading a chat and sending a follow-up. The preview uses a host pairing key and has no shared account service. |
| Chat from the phone | Host verified | The host fetched a live response from Omi Local v1 and persisted it. Follow-ups are visible from the companion and browser desktop. They do not sync back into the native Mac chat window. |
| Computer screen and cursor | Preview implemented | Captured the Mac’s primary display with a cursor overlay. Tests confirm that access requires pairing and that screen and input endpoints are off by default. Live clicking, scrolling and typing from a physical phone remain unverified. |
| Android screen on Mac | Launcher ready | Verified scrcpy starts and the launcher detects missing ADB devices. Live mirroring requires an authorized Android phone or booted emulator. |
| Windows | Desktop browser preview | Added a Windows host launcher and served the desktop preview locally. Windows execution and screen control still need a Windows PC. A native Windows installer is pending. |

The preview runs locally and supports Ollama. The phone can chat with that model and use manual desktop controls. Autonomous screen-driven work is pending.

Verification completed with 47 React Native tests, three companion host tests, TypeScript checking, and macOS and iOS simulator builds.
