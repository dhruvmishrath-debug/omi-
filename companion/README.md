# Omi Companion

The same React Native app runs on Android and iOS. It can load a paired computer’s Omi chats, continue a chat using the host’s local Ollama model, and control the host’s primary display when the desktop host enables it. The Windows desktop preview runs in a browser served by the same host.

## Open Omi in Expo Go

Install [Expo Go for SDK 58](https://expo.dev/go?sdkVersion=58) on your phone. From the Omi project folder, run these commands with a Node.js version supported by Expo SDK 58.

```sh
cd companion/expo
npm ci
npm start
```

With your phone and computer on the same Wi-Fi, scan the QR code using Expo Go on Android or the Camera app on iPhone. On a physical iPhone, sign into the same Expo account in Expo Go and in the CLI with `npx expo login`. Press `i` in the Expo terminal to open the iOS Simulator on a Mac.

For a USB-connected Android device with Expo Go installed, start Expo on port 8082 to leave port 8081 available for the desktop project.

```sh
npm start -- --localhost --port 8082
```

In a second terminal, forward the Expo and Omi ports, then open the app on the phone.

```sh
adb reverse tcp:8082 tcp:8082
adb reverse tcp:8765 tcp:8765
adb shell am start -a android.intent.action.VIEW -d 'exp://127.0.0.1:8082' -p host.exp.exponent
```

The Expo server loads the mobile app. Start the Omi host and pair separately to use your computer’s chats and controls.

## Chat and work from the phone

- **Chat** opens the Omi welcome screen and composer. Choose **Ask** to talk to the host’s Ollama model.
- **History** shows the host’s conversations. Search titles or message text, open a conversation, or tap **New chat**. In Expo Go you can copy a prompt, a reply, or an individual code block.
- **Plan** drafts a plan. Start the host with `--workspace "/path/to/project"` to let Plan read that folder. Add `--allow-code` to also offer **Code** on the phone.
- **Code** asks you to confirm each request before the Omi agent can create or edit files in that folder. The host uses the selected local model, which needs Ollama tool support for workspace actions.

```sh
./companion/Start-Omi-Mac.command --model omi-local:v1 --workspace "/path/to/project" --allow-code
```

Run that command from the Omi project directory. If a host is already running on port 8765, stop it with Control-C in its terminal before starting the new one. Pair again with the new key it prints. The Windows launcher accepts the same flags.

## Start the host

Open the Omi project folder on macOS or Windows and install Ollama with a model. The host starts the Ollama app when the first chat request finds its server stopped. Python 3.9 or later is required.

```sh
python3 companion/host.py --model llama3.2:3b
```

On Windows, use `py -3` in place of `python3`. On your Mac, use `--model omi-local:v1` if you installed that model. Keep the chosen model installed; Omi can start Ollama, but it does not download model weights automatically. To use the Windows desktop preview, open `http://127.0.0.1:8765` in your browser and enter the pairing key from the host terminal. The host keeps the key in memory and creates a new one on each start.

The Mac host reads chat history from the native Omi app. The companion and Windows preview save their follow-ups in a separate local history file, which both can read. The Mac app shows companion messages alongside its own history. Each source keeps its own local file. On Windows you can also supply `--history /path/to/omi-export.json` to read an exported Omi chat history.

## Pair the phone

### Same Wi-Fi

On your Mac, open **Omi → Settings → General → Pair a phone → Show QR**. On the phone, open Omi Companion and tap **Scan pairing QR**. You can also copy the full code from the Mac and paste it into the phone app. Keep both devices on the same private network. The QR expires after two minutes and allows one phone to connect. Use **Stop** in the Mac settings to end that connection.

The Mac app uses a Python environment for the encrypted connection. Set it up once from the Omi project directory:

```sh
python3 -m venv "$HOME/.omi/companion-venv"
"$HOME/.omi/companion-venv/bin/python" -m pip install -r companion/wireless-requirements.txt -r companion/requirements.txt
```

On Windows, you can show a copyable pairing code from the host terminal:

```bat
py -3 -m pip install -r companion\wireless-requirements.txt
companion\Start-Omi-Windows.cmd --wireless
```

Enable **Show phone typing and searches** before generating a QR to show drafts and searches in the Mac’s **Phone** row. Open the matching chat there to read sent messages and replies. Enable **Share this Mac’s screen** before generating a QR to use **Computer screen** on the phone. Use `host.py --wireless --workspace /path/to/project` for workspace access.

### USB or private HTTPS

For a physical Android device connected over USB, authorize USB debugging, then run `adb reverse tcp:8765 tcp:8765`. Enter `http://127.0.0.1:8765` in Omi on Android. The same address works in the iOS simulator on the host Mac.

To pair across different networks, use a private HTTPS connection to the loopback host. For example, install Tailscale on both devices, sign into the same private network, and use [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) to proxy port 8765. Enter the resulting HTTPS address and the host’s pairing key in Omi. Omi does not run an account or cloud sync service.

## Computer screen and cursor

Install the optional input and capture dependencies with `python3 -m pip install -r companion/requirements.txt`, then start the host with `--screen` to enable the tab. The phone can move, click, right-click, double-click, drag, scroll, use Find, and type in the current window. On macOS, grant Screen Recording for viewing and Accessibility for clicks. Screen control is available only during the host session. Press Control-C in its terminal to disconnect all clients. Screen capture covers the primary display and currently sends refreshes rather than a video stream.

## Mirror Android on the Mac over Wi-Fi

1. Install [scrcpy](https://github.com/Genymobile/scrcpy) and Android Platform Tools with Homebrew.
   ```sh
   brew install scrcpy
   brew install --cask android-platform-tools
   ```
2. Connect both devices to the same Wi-Fi. On Android 11 or newer, enable **Developer options → Wireless debugging** and tap **Pair device with pairing code**.
3. In **Omi → Settings → General → Android wireless mirroring**, enter the address and six-digit code from that dialog and click **Pair**.
4. Enter the address shown on the main **Wireless debugging** screen and click **Open**. The Android screen opens in a separate scrcpy window. The pairing and connection screens typically show different ports.

### Mirror from Terminal

Install [scrcpy and Android platform tools](https://github.com/Genymobile/scrcpy), connect one Android device that authorizes USB debugging, and run:

```sh
python3 companion/host.py --mirror-android
```

This opens the Android screen in a separate window. For a virtual Android phone, boot one emulator and disconnect other ADB devices before running the same command.

## Build the standalone companion

The Expo Android project uses Java 17, Android Platform 37, Build Tools 37.0.0, NDK 27.1.12297006, and CMake 3.22.1. Set `ANDROID_HOME` to that SDK. From the Omi project directory, build the ARM64 APK with these commands.

```sh
cd companion/expo
npm ci
npx expo prebuild --platform android
cd android
./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

The standalone APK is at `companion/expo/android/app/build/outputs/apk/release/app-release.apk` relative to the project root. It includes the JavaScript bundle and uses the template signing key for local testing. For a physical device with USB debugging enabled, install it with `adb install -r app/build/outputs/apk/release/app-release.apk` from the generated Android directory.

### React Native native projects

The app uses the existing React Native iOS and Android projects. For iOS, install pods and build the Omi scheme in Xcode. For Android, point `ANDROID_HOME` at an installed SDK with platform 36, build-tools 36.0.0, and the NDK specified in `android/build.gradle`, then run `./gradlew :app:assembleDebug -PomiBundleDebug` from `android` to build an APK with JavaScript included.
