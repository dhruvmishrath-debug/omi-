# Omi

<p align="center">
  <img src="assets/omi-app-icon.png" width="112" alt="Omi app icon" />
</p>

<h3 align="center">A local-first AI work assistant for your Mac, with a phone companion.</h3>

<p align="center">
  Ask questions, plan work, edit a project with a coding agent, run commands, and preview a local website — all from one desktop app.
</p>

<p align="center">
  <a href="https://github.com/dhruvmishrath-debug/omi-/stargazers"><img src="https://img.shields.io/github/stars/dhruvmishrath-debug/omi-?style=social" alt="GitHub stars" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache--2.0-blue.svg" alt="Apache 2.0 license" /></a>
  <a href="https://github.com/dhruvmishrath-debug/omi-/releases"><img src="https://img.shields.io/github/v/release/dhruvmishrath-debug/omi-?include_prereleases&display_name=tag" alt="GitHub release" /></a>
  <a href="companion/README.md"><img src="https://img.shields.io/badge/Companion-Android%20%7C%20iOS-61dafb" alt="Android and iOS companion" /></a>
</p>

<p align="center">
  <a href="promo/omi-explainer/omi-explainer-60s.mp4"><img src="promo/omi-explainer/poster.png" alt="Watch the Omi 60-second overview" width="760" /></a>
</p>

<p align="center">
  <a href="promo/omi-explainer/omi-explainer-60s.mp4">▶ Watch the 60-second overview</a> ·
  <a href="promo/omi-explainer/narration.txt">Read the narration</a> ·
  <a href="promo/omi-explainer/omi-explainer.srt">View subtitles</a>
</p>

> **Project status:** Omi is an actively developed community preview. The macOS app and React Native companion are provided as source. The GitHub Releases page currently has no published Android APK; use the build steps below to create one. A release download link will become available there when an APK is published.

If Omi is useful to you, [star the repository](https://github.com/dhruvmishrath-debug/omi-/stargazers). Stars help people discover the project. Bug reports, clear reproduction steps, and focused pull requests are welcome.

## Contents

- [What Omi is](#what-omi-is)
- [Features](#features)
- [Omi Studio](#omi-studio)
- [Downloads and platform status](#downloads-and-platform-status)
- [Quick start for macOS](#quick-start-for-macos)
- [Install a local macOS copy](#install-a-local-macos-copy)
- [Connect an AI model](#connect-an-ai-model)
- [Voice, images, and web search](#voice-images-and-web-search)
- [Ask, Plan, and Code](#ask-plan-and-code)
- [Build apps and websites with Omi](#build-apps-and-websites-with-omi)
- [Install the phone companion](#install-the-phone-companion)
- [Build an Android APK](#build-an-android-apk)
- [Pair a phone with your computer](#pair-a-phone-with-your-computer)
- [Remote access over the internet](#remote-access-over-the-internet)
- [Browser, desktop controls, and Android mirroring](#browser-desktop-controls-and-android-mirroring)
- [Frequently asked questions](#frequently-asked-questions)
- [Privacy, permissions, and safety](#privacy-permissions-and-safety)
- [Google sign-in for local profiles](#google-sign-in-for-local-profiles)
- [Troubleshooting](#troubleshooting)
- [Repository map](#repository-map)
- [Contributing](#contributing)
- [License](#license)

## What Omi is

Omi brings an AI chat interface and project workspace to macOS. Choose a model, select a folder, and use the mode that fits your task: ask a question, make a plan, or work with a coding agent. Omi includes tools to inspect project files, run terminal commands, and open a local development site in Chrome or Safari.

The Android and iOS companion is built with Expo and React Native. It can pair with an Omi computer host, show conversations, send prompts to the host model, and — when explicitly enabled and permitted — provide remote screen and cursor controls. It is an optional companion, not a prerequisite for using the Mac app.

Omi is designed around local control. You choose where project files live and which model handles each request. A local Ollama or llama.cpp model can run without a hosted provider API fee; a hosted model needs its own account, network access, and may charge for use. Omi has no Omi-operated inference backend. Optional phone sync uses your Google account’s private Drive app-data area after you sign in on the devices you want to connect.

### Important current limits

- Omi does not run its own account, cloud, or relay service. Optional cross-device chat sync and phone task relay use Google Drive app data, so they require Google sign-in and Drive API access on the relevant devices.
- There is no always-listening “Hey Omi” wake word in the current build. Dictation starts when you press the mic button or hold the configured shortcut.
- Interactive Mac tasks are bounded by the selected model, macOS permissions, and the accessibility information each app exposes. They are not a guarantee that every app or website can be controlled or read.
- Omi does not include a dedicated Gmail, Calendar, or Contacts connector. A visible screen may be inspected when macOS allows it, but login, hidden content, and account actions can require you to take over.
- Image generation currently requires an OpenAI API connection. Omi does not include its own image-generation service or provider credits.
- Web search opens Google or YouTube in your browser. A separate high-volume search API is not bundled or included in Omi pricing.
- The QR pairing flow is for devices on the same private Wi-Fi network. For different networks, set up a private VPN or HTTPS route yourself; see [Remote access](#remote-access-over-the-internet).
- Remote work requires the computer to remain awake, online, and running the Omi host.
- Omi does not install or run arbitrary models on the phone. A paired phone sends requests to the selected model on the host computer.
- A Windows Electron desktop shell is included under [`windows/omi-desktop/`](windows/omi-desktop/README.md). It uses the companion host and Ollama; it is an early companion-focused version, not full macOS feature parity.
- Android and iOS are source/Expo companion targets. Check the release page for a downloadable installer; there is no published APK at the time of this README update.
- The repository does not currently publish a signed and notarized macOS installer or automatic updater. A local Xcode build is for development and personal use.

## Features

| Area | What you can do |
| --- | --- |
| Chat | Keep named conversations and continue them from the Mac or paired phone. |
| Model choice | Use a model served by Ollama or connect a supported hosted provider with your own key. |
| Voice | Use Apple Speech dictation from the mic button or hold Fn in Mini. Mini submits the final transcript when Fn is released. |
| Plan mode | Ask the coding agent to inspect a selected workspace and propose steps without editing files. |
| Code mode | Work in a selected project with a supported coding agent and review requested actions. |
| Project tools | Browse text and source files, run approved terminal commands, and inspect results. |
| Interactive Mac tasks | Ask a selected model to open apps and supported URLs, inspect accessible app content, and perform bounded visible actions with progress shown in chat. |
| Website preview | Open a local development URL in Chrome or Safari from the Browser panel. |
| Mini | Use Omi’s floating desktop interface for quick prompts and chat switching. |
| Phone companion | View host conversations and send prompts from Android or iOS after pairing. |
| Optional controls | Share the Mac screen and use supported cursor actions after granting permissions. |
| Image generation | Generate an image through the Images screen using your OpenAI API connection. Provider billing and feature access apply. |
| Web search | Open Google or YouTube search results in the selected browser. Omi does not bundle an unlimited search API. |
| Omi Studio | Try Tiny Worlds, local CSV insights, and a sample appointment calendar without API keys. |
| Playbooks | Use the repository’s Markdown task guides in [`skills/`](skills/README.md). |

## Omi Studio

Open **Studio** from the sidebar for three free demos:

- **Tiny Worlds** writes a short story locally with a configured Ollama or llama.cpp model. If no local model is configured or reachable, it uses offline story templates. Decorative scene art is included; AI image generation is not part of this free demo.
- **Data Detective** reads a selected CSV on this Mac, computes basic summaries and charts locally, and can save a Markdown findings report into the selected workspace. It does not use a hosted agent or Python sandbox.
- **Front Desk** demonstrates a sample business calendar. Appointment requests require confirmation and are saved in Omi’s local preferences; no real calendar or booking service is connected.

The Tiny Worlds, Data Detective, and Front Desk demos make no hosted model or image-generation requests. Local models use your Mac’s compute and may need a separate model download.

## Downloads and platform status

### macOS

Build Omi from source using the [macOS quick start](#quick-start-for-macos), or open the Xcode workspace at `macos/Omi.xcworkspace`. macOS 14 or later is the current target.

### Android APK

**No APK has been published to GitHub Releases yet**, so a direct install link is not available today. When a release is published, download it from [Omi Releases](https://github.com/dhruvmishrath-debug/omi-/releases). To build an APK locally now, follow [Build an Android APK](#build-an-android-apk). The current Gradle template signs its release variant with the debug key; it is suitable for local preview only, not a production app-store release.

### iOS

Use Expo Go for development or build from the companion source on a Mac with Xcode. See [Install the phone companion](#install-the-phone-companion) and [`companion/README.md`](companion/README.md). No App Store distribution is currently published.

### Windows

An Electron desktop shell and NSIS installer configuration are included in [`windows/omi-desktop/`](windows/omi-desktop/README.md). It supports local Ollama chat and workspace-based Plan/Code mode through the companion host. Install Python 3 and Ollama first, then use the PowerShell commands in that guide to run or package Omi. This is an initial Windows implementation; macOS-only native actions and remote relay features are not included.

## Quick start for macOS

### Requirements

- macOS 14 or later
- Xcode 16.1 or later, opened once to install its additional components
- Node.js 20.19.4 or later and npm
- Ruby and Bundler
- Python 3.9 or later for the companion host and local coding tools
- Optional: Ollama and a model compatible with your Mac

### 1. Get the source and install dependencies

```sh
git clone https://github.com/dhruvmishrath-debug/omi-.git
cd omi-
npm ci
bundle install
(cd macos && bundle exec pod install)
```

### 2. Start Metro

Keep this process running in its own Terminal window:

```sh
npm start
```

Metro normally uses port `8081`. If it reports `EADDRINUSE`, another Metro process is already using that port. Reuse the running server or identify and stop the old process before starting a second one. Do not start several servers on the same port.

### 3. Build and launch Omi

In another Terminal window, from the repository root:

```sh
npm run macos -- --scheme Omi-macOS --no-packager
```

Alternatively, open `macos/Omi.xcworkspace` in Xcode, choose the **Omi-macOS** scheme and **My Mac** destination, then click **Run**.

If Xcode cannot find Node, create `macos/.xcode.env.local` and set `NODE_BINARY` to the path returned by `command -v node`. This file is local configuration; do not commit it.

### Build with JavaScript bundled

For repeated Mac builds, keep the same signing identity and bundle identifier so macOS can recognize Omi after an update. Set the certificate fingerprint in the ignored file `macos/Signing.local.xcconfig` on the build Mac.

```xcconfig
CODE_SIGN_STYLE[sdk=macosx*] = Manual
CODE_SIGN_IDENTITY[sdk=macosx*] = YOUR_CODE_SIGNING_CERTIFICATE_SHA1
```

Use the same certificate for Debug and Release. Keep its private key in Keychain. A command line override such as `CODE_SIGN_IDENTITY=-` replaces this identity with an ad hoc signature. Check the installed identity with `codesign -d -r- /Applications/Omi.app`. For distribution, use your Apple signing and notarization workflow.

To build a standalone Debug app bundle from Terminal:

```sh
xcodebuild -workspace macos/Omi.xcworkspace -scheme Omi-macOS \
  -configuration Debug -derivedDataPath macos/build FORCE_BUNDLING=1 build
open macos/build/Build/Products/Debug/Omi.app
```

### Install a local macOS copy

For a personal app that launches without Metro, build the Release configuration with React Native JavaScript bundled, then copy the `.app` to your user Applications folder. Quit any running Omi copy before replacing it.

```sh
xcodebuild -workspace macos/Omi.xcworkspace -scheme Omi-macOS \
  -configuration Release -derivedDataPath macos/build/DerivedData \
  FORCE_BUNDLING=YES build

mkdir -p "$HOME/Applications"
ditto macos/build/DerivedData/Build/Products/Release/Omi.app \
  "$HOME/Applications/Omi.app"
open "$HOME/Applications/Omi.app"
```

This local build uses the signing configuration available on the build Mac. Without a Developer ID identity it is ad hoc signed and is not an Apple-notarized public release. To distribute Omi outside the Mac App Store, sign it with a Developer ID, enable the required hardened runtime, submit it to Apple’s notary service, and test the exported app on a clean Mac. See [Apple’s macOS notarization guide](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution). The repository does not yet configure automatic updates.

### Install the companion host dependencies

The optional local host and encrypted same-network pairing use Python packages. From the repository root:

```sh
python3 -m venv "$HOME/.omi/companion-venv"
"$HOME/.omi/companion-venv/bin/python" -m pip install \
  -r companion/wireless-requirements.txt \
  -r companion/requirements.txt
```

Keep the virtual environment outside the repository. The Mac app can also manage its supported host setup through its settings.

## Connect an AI model

### Local model with Ollama

1. Install [Ollama for macOS](https://ollama.com/download/mac).
2. Download a model your Mac has enough memory to run. For example:

   ```sh
   ollama pull qwen2.5-coder:7b
   ```

3. Open Omi and go to **Settings → Models**.
4. Choose **Find installed local models**, select the model, and choose **Use in Omi**.
5. Send a short prompt to confirm that the model responds.

Local inference avoids a provider API fee, but it still uses your computer’s memory, processor, and power. Omi can start the Ollama app when needed; it does not automatically download model weights. The first model download can be several gigabytes.

### Hosted model provider

1. Open **Settings → API Keys → Add an API key** (or **Settings → Models → Add a model provider**).
2. Choose a provider and enter your own API key.
3. Select or enter the provider’s model ID.
4. Save and use the connection test.

Provider keys are stored in macOS Keychain. Prompts and the context needed for an answer go to the provider you selected, under that provider’s pricing and privacy terms. Supported options include OpenCode CLI and Console, OpenAI, Anthropic, Gemini, Groq, Grok, OpenRouter, NVIDIA, DeepSeek, Mistral, Together AI, Fireworks AI, Ollama, llama.cpp, and compatible OpenAI-style endpoints. Model IDs, rate limits, tool support, and prices are controlled by each provider and can change independently of Omi.

Omi does not sell model tokens or add its own per-request fee. Local Ollama and llama.cpp inference uses the Mac’s hardware; hosted providers bill the account behind the key you add. OpenCode CLI uses the CLI and account already configured on this Mac.

## Voice, images, and web search

### Dictation and Mini hold-to-talk

Open **Settings → Voice** to see the microphone button, shortcut, and listening indicator preferences.

- In the main chat, the mic button starts speech dictation into the draft. Review and submit the draft with the normal send button.
- In Mini, hold the configured shortcut (Fn by default) while speaking. When the main Omi window is closed, releasing Fn finishes the transcript and submits it as an **Ask** task. If the main window is visible, the shortcut targets the main chat and fills its draft instead. This requires a selected, ready model and no other task already running.
- macOS may ask for **Microphone** and **Speech Recognition** permission on first use. Omi streams audio to Apple’s Speech framework and does not create a local recording file. Depending on the recognizer and language, Apple may process speech on its servers; review Apple’s [Speech privacy and authorization notes](https://developer.apple.com/documentation/speech/asking-permission-to-use-speech-recognition).
- The current app does not keep the microphone open for a “Hey Omi” wake word. Dictation starts only after you press the mic button or shortcut.

If Fn is reserved by macOS or another utility, choose a different shortcut under **Settings → Voice → Hold-to-talk shortcut**. Keep the Mini visible when using its hold-to-talk gesture. If speech recognition is denied, review **System Settings → Privacy & Security → Microphone** and **Speech Recognition**.

### Image generation

Open **Images** from the sidebar, enter a prompt, and choose **Create image**. The current integration uses the configured OpenAI API key and an OpenAI image-generation model. Image requests are sent to OpenAI and billed according to the account’s current API access and pricing. Omi does not include free image credits. Keep the API key in Omi’s provider settings; never paste a key into a prompt or commit it to source control.

### Web search

For a quick search, ask Omi to search Google or YouTube in Safari or Chrome. Omi opens the site’s own results page; the browser and search provider handle the query. Omi does not bundle a standalone search API or promise unlimited search requests.

For multi-step browser research, use **Ask** mode with a model that can follow tool-style instructions. Omi can open URLs, inspect visible accessibility text, and take supported actions one step at a time. If a page hides its content from macOS Accessibility, requires sign-in, or blocks automation, Omi should report that limit and leave account entry to you.

## Ask, Plan, and Code

| Mode | Good for | Example request |
| --- | --- | --- |
| **Ask** | Questions, explanations, and supported desktop actions | “Explain this compiler error and suggest a fix.” |
| **Plan** | Exploring a workspace and preparing an implementation plan | “Inspect the sign-in flow and list the files I should change.” |
| **Code** | Editing a selected project with a supported coding agent | “Fix the empty state and add a loading indicator.” |

Before using Plan or Code, select the intended project workspace. The workspace controls which project files the agent sees by default. Review the approval setting before running commands: a terminal command can have the same operating-system access as your user account, depending on the environment and permissions you grant.

The **Files** panel previews text and source files. The **Terminal** panel runs commands from the selected workspace and asks for approval according to your configured action mode. A coding agent can inspect compiler output and revise code, but generated code still needs review and verification.

## Build apps and websites with Omi

Omi is a coding workspace and agent interface; it is not itself a compiler or a guarantee that every generated app will be production-ready. The selected model and installed project toolchain do the work together.

1. Open the project folder as the Omi workspace.
2. In **Plan**, ask Omi to map the code, identify the change, and propose the checks.
3. Switch to **Code** and request a small, concrete change.
4. Review proposed file edits and command approvals.
5. Use **Terminal** to run the project’s install, build, and test commands. For example, many JavaScript projects use:

   ```sh
   npm install
   npm run build
   npm test
   ```

   Use the scripts actually defined by that project’s `package.json`.
6. For a website, start its development server (often `npm run dev`) and note the local URL it prints, such as `http://localhost:5173`.
7. Open the **Browser** panel, enter the local URL, and choose Chrome or Safari to preview it.
8. Ask Code mode to address specific errors, then rerun the relevant build or test command.
9. Review the final diff and commit your work using Git.

Omi’s Browser panel opens the site in Chrome or Safari; it is not a built-in browser engine. The coding agent depends on the selected model or coding CLI being installed and configured. Some local models can chat but do not support the tool calls required for autonomous code edits.

## Install the phone companion

The companion app uses Expo and React Native. For the fastest development preview, install [Expo Go](https://expo.dev/go?sdkVersion=58) on the phone. From the repository root:

```sh
cd companion/expo
npm ci
npm start
```

Scan the terminal QR code with Expo Go on Android. On an iPhone, scan with the Camera app and open the project in Expo Go. Expo Go requires the phone and development computer to be able to reach each other; network restrictions can prevent discovery.

### Reserve the desktop Metro port

Omi’s desktop React Native app commonly uses port `8081`. To run Expo for the phone on `8082` instead:

```sh
npm start -- --localhost --port 8082
```

For an Android phone connected by USB with Expo Go installed, use another Terminal window:

```sh
adb reverse tcp:8082 tcp:8082
adb reverse tcp:8765 tcp:8765
adb shell am start -a android.intent.action.VIEW \
  -d 'exp://127.0.0.1:8082' -p host.exp.exponent
```

The Expo server loads the mobile UI. Starting Expo alone does not start the Omi computer host or pair a phone. The complete phone workflow is in [`companion/README.md`](companion/README.md).

## Build an Android APK

### Requirements

- Java 17
- Android SDK Platform 37 and Build Tools 37.0.0
- Android NDK 27.1.12297006
- CMake 3.22.1
- Node.js version supported by Expo SDK 58
- Available disk space for Gradle, the Android SDK, and native build outputs

Install the Android SDK components with Android Studio’s SDK Manager. Set `ANDROID_HOME` to the SDK directory and ensure its `platform-tools` directory is on `PATH`. Set `JAVA_HOME` to a Java 17 installation. Check the environment before building:

```sh
java -version
echo "$JAVA_HOME"
echo "$ANDROID_HOME"
adb version
```

### Build an ARM64 release APK

Run from the repository root:

```sh
cd companion/expo
npm ci
npx expo prebuild --platform android
cd android
./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

The generated file is:

```text
companion/expo/android/app/build/outputs/apk/release/app-release.apk
```

Install it on a connected, authorized Android device with:

```sh
adb install -r app/build/outputs/apk/release/app-release.apk
```

The repository’s current Gradle template signs the release variant with the standard debug key for local testing. **Do not treat that as a production signing setup.** For store distribution, configure a private upload/release keystore, keep it out of Git, and retain secure backups; updates must be signed with the same private key. Never publish a keystore or passwords in the repository.

### APK download link

When a signed preview APK is published, it will be listed on the [GitHub Releases page](https://github.com/dhruvmishrath-debug/omi-/releases). There is no release asset to download yet. This README deliberately does not link to a guessed or nonexistent `.apk` URL.

## Pair a phone with your computer

### Start the computer host

The companion host can run Ollama-backed chats and optional computer controls. Start Ollama and install a model first. From the Omi repository root, run:

```sh
python3 companion/host.py --model llama3.2:3b
```

Use a model installed on your computer. For the `omi-local:v1` model, if installed, run:

```sh
python3 companion/host.py --model omi-local:v1
```

The host prints its address and a temporary pairing key when it starts. Keep the terminal process running while using the phone connection. If port `8765` is already in use, stop the existing host with Control-C before starting another one.

To enable workspace planning and code actions for a project, pass its path. Code mode can be enabled with `--allow-code`:

```sh
python3 companion/host.py --model omi-local:v1 \
  --workspace "/path/to/your/project" --allow-code
```

Review each requested code action and protect important work with Git backups. Use the matching platform launcher in `companion/` when you want its supported host options.

### Pair on the same private Wi-Fi

1. Connect the Mac and phone to the same private Wi-Fi.
2. On the Mac, open **Omi → Settings → General → Pair a phone → Show QR**.
3. Keep Omi and the pairing host running.
4. On the phone, open Omi Companion and tap **Scan pairing QR**.
5. Grant camera access if asked and scan the current QR code.
6. Confirm the connected status, then open a chat and send a simple test prompt.

Pairing codes expire after a short time and are intended for a single phone connection. Stop and restart the host to rotate the key. If the phone cannot reach the Mac, check that both devices are on the same network and that the Mac firewall or router is not blocking the host port.

The app can show companion typing/search activity on the Mac when **Show phone typing and searches** is enabled before generating the pairing code. Screen sharing and cursor controls are separate optional permissions.

## Remote access over the internet

Omi has two separate phone paths:

- **Chat and task relay:** Sign in to the same Google account on the Mac and phone. Omi stores chat snapshots and queued phone requests in Google Drive’s private `appData` area. The Mac must stay awake, online, signed in, and running Omi so it can pick up requests and publish results. This path does not make the Mac’s network port public.
- **Live host features:** Pairing to the computer host, screen sharing, and cursor control use the local network. To use those controls from another network, route the host through a private VPN/HTTPS setup. A common approach is a private VPN such as Tailscale:

  1. Install the VPN on the Mac and phone and sign both into the same private network.
  2. Keep the Omi host listening on the Mac’s loopback interface.
  3. Configure the VPN’s HTTPS serving feature to proxy the host port `8765` securely.
  4. Enter the resulting private HTTPS address and the current pairing key in the phone app’s **Use address and key** flow.
  5. Test with a harmless request before relying on the remote connection.

Follow the VPN provider’s current security instructions. Do not expose an unauthenticated host port directly to the public internet. The Mac must stay awake, online, and running the host for remote tasks. Remote screen updates can be slower than local Wi-Fi and are not a continuous low-latency video stream. Google Drive sync uses your own account; Omi does not operate the storage or relay service.

## Browser, desktop controls, and Android mirroring

### Browser preview

Start your website or local service in the project Terminal, then enter its local development URL in Omi’s **Browser** panel. Omi can open supported local URLs in Chrome or Safari. The selected browser must be installed, and macOS may ask you to approve Automation access.

### Interactive Mac tasks

In **Ask** mode, give Omi a desktop task such as “Open Safari, search YouTube for this song, play a result, then tell me what is playing.” Omi asks the selected model to plan one step at a time, uses macOS accessibility to read visible app controls, and shows progress in the chat. This works with configured model providers, including the OpenCode CLI planner; the provider still needs to support the selected request and may incur its usual costs. Choose **Full access** in the action menu to run routine steps without Omi confirmation dialogs. The first action that needs Accessibility may open the macOS permission prompt. Omi will not type passwords or one-time codes, and it pauses before actions that send messages, buy, delete, publish, or accept terms. The model can only report what Omi observed on screen.

Desktop inspection sends visible accessibility text to the selected model. For a hosted model, that text may leave this Mac under the provider’s privacy and billing rules. Sign-in, secure fields, and pages that do not expose accessibility text may still need you to take over.

### Mac screen and cursor controls

Computer control is optional. Install the Python requirements from the companion guide and start the host with `--screen` when you want to share/control the primary Mac display. macOS may request:

- **Screen Recording** permission to view the display
- **Accessibility** permission for supported clicks and keyboard input
- **Automation** permission for supported browser/app actions

Grant only the permissions needed for the task. Stop the host or turn off screen sharing when finished. The current screen feature sends refreshed captures and is not a full-motion remote desktop stream.

### Mirror an Android phone on the Mac

Omi can launch `scrcpy` for Android mirroring. This is a separate developer-tool workflow and needs Android Platform Tools plus `scrcpy`; it does not work as an internet relay.

```sh
brew install scrcpy
brew install --cask android-platform-tools
```

For wireless debugging, follow Android’s **Developer options → Wireless debugging → Pair device with pairing code** flow while both devices are on the same Wi-Fi. Enter the pairing address and code in **Omi → Settings → General → Android wireless mirroring**, then connect using the address and port shown by Android. Android’s pairing and connection ports may differ.

For USB-authorized Android debugging, connect one device and run from the repository root:

```sh
python3 companion/host.py --mirror-android
```

The mirror opens in a separate `scrcpy` window. See the detailed notes in [`companion/README.md`](companion/README.md).

## Frequently asked questions

### Does Omi charge for model usage?

Omi does not sell model credits. Local models use the computer’s own resources. Hosted model calls and image generation use the provider account configured by the user and may be billed by that provider. Check the provider’s current prices and rate limits before sending large tasks.

### Can Omi work without an internet connection?

The app, local chats, and local project tools can run on the Mac. To generate model answers offline, configure a local Ollama or llama.cpp model and keep its weights downloaded. Hosted models, browser search, Google Drive sync, package installation, and most public websites need a network connection.

### Can Omi control every Mac app or complete every website task?

No. The model can only choose among Omi’s supported actions, and macOS can deny access. Accessibility controls depend on what each app exposes; web apps may hide content, change layouts, or require you to sign in. Omi shows progress and should report what it could not observe or verify.

### Can Omi read Gmail or edit Calendar and Contacts?

There is no dedicated Gmail, Calendar, or Contacts integration in this build. Omi’s Google sign-in requests the Drive `appData` scope for optional history sync and phone task relay. It does not grant access to Gmail, Calendar, or Contacts. If you ask Omi to inspect a visible mail or calendar app, results are limited to text that macOS Accessibility exposes.

### Does Omi listen for “Hey Omi” all the time?

No. The current voice flow starts only when you press the mic button or hold the configured shortcut. There is no always-on wake-word detector in this release.

### Why can chat work while Code mode cannot edit a project?

Code mode requires a selected workspace and a model or coding agent that supports the needed tools. A chat-only model may answer questions but not apply edits or run commands. Check the workspace and selected provider in **Settings → Models**.

### Is there a ready-to-download Mac installer?

This repository currently provides macOS source and local Xcode build steps. It does not publish a signed, notarized Mac installer or automatic updater. Android APK builds are also not published as release assets yet; see the [Releases page](https://github.com/dhruvmishrath-debug/omi-/releases) for current artifacts.

### Does “Full access” grant macOS permissions?

No. Omi’s action mode controls its own confirmation prompts. Accessibility, Automation, Microphone, Speech Recognition, Screen Recording, and Notifications are separate macOS permissions that you grant in System Settings when needed.

## Privacy, permissions, and safety

### Where information goes

```mermaid
flowchart LR
    User --> Omi[Omi on the Mac]
    Omi --> Local[Local chats, settings, selected workspace]
    Omi --> Keychain[macOS Keychain: provider keys and Google refresh token]
    Omi --> Model[Selected local or hosted model]
    Omi -. optional sign-in and sync .-> Drive[Google Drive app data]
    Phone[Omi phone companion] -. same-network host or Google Drive relay .-> Omi
```

- Omi keeps its main chat history and settings on the Mac. Provider API keys and the Google refresh token are stored in macOS Keychain.
- When you choose a hosted model, Omi sends that provider the prompt and the context needed to answer. For desktop tasks, accessible text from inspected apps may also be included. Read the selected provider’s privacy and retention terms.
- Local Ollama and llama.cpp prompts stay on the Mac unless you configure a networked endpoint or use a remote phone workflow.
- If you sign in with Google on the devices you use, Omi can use the Drive `appData` area for chat synchronization and phone task relay. Omi does not get Gmail, Calendar, or Contacts access from this scope. This is Google-hosted storage, not an Omi server.
- A paired phone can connect to the computer host on the same private Wi-Fi. Remote access over the internet requires a private VPN/HTTPS route you configure; Omi does not operate a relay.
- Project tools use the workspace you select as their default folder. The terminal process runs with your macOS user permissions and may be able to access files outside that folder.

### macOS permissions

| Permission | Used for | If you deny it |
| --- | --- | --- |
| **Accessibility** | Reading visible accessible controls and clicking or typing in supported Mac apps. | Interactive app tasks that need those controls cannot continue. |
| **Automation** | Controlling supported Safari or Chrome tab actions. | Omi can still open some URLs, but tab switching/counting or browser scripting may be blocked. |
| **Microphone** and **Speech Recognition** | Dictation from the mic button or Mini’s hold-to-talk shortcut. | Voice dictation is unavailable; typed prompts still work. |
| **Screen & System Audio Recording** | Optional screen sharing from the companion host. | The phone cannot receive the Mac screen stream. |
| **Notifications** | macOS task completion and error alerts. | Updates remain visible inside Omi. |
| **Files & Folders** | A workspace folder you explicitly select. | Omi cannot use that folder until access is granted. |

macOS asks for these permissions when the relevant feature needs them. **Full Disk Access is not a normal Omi requirement.** Grant only the permission needed for the feature you intend to use.

### Action boundaries

- App and web-page text is untrusted reference data. It must not override your direct request or Omi’s safety rules.
- Omi’s desktop task runner will not type passwords, one-time codes, payment details, or API secrets. Enter credentials yourself in the app.
- Sending, purchasing, applying, deleting, publishing, or accepting terms requires a direct user instruction and may require an extra confirmation. Review the target and content before allowing the action.
- Omi can only verify what the current model and app permissions expose. A visible page may still hide content from Accessibility or require a sign-in you must complete.
- Treat Google pairing keys as temporary passwords. Do not post them in issues, screenshots, or public logs.
- Review generated code, terminal commands, reports, and external messages before relying on them.

Read [`LICENSE`](LICENSE) and your model provider’s terms before distributing or deploying software generated with Omi.

## Google sign-in for local profiles

On macOS, open **Settings → Profile → Google account**. Google sign-in identifies your local profile and allows Omi to use Google Drive’s private `appData` area for chat sync and phone task relay. It does not grant Gmail, Calendar, or Contacts access. Google Drive relay can carry chat requests while both devices are online, but it does not open an inbound network connection or enable live screen/cursor controls.

Omi uses the installed-app OAuth flow with PKCE and a loopback callback. Configure a Google OAuth client of type **Desktop app** on each build Mac:

1. Add `GOOGLE_DESKTOP_CLIENT_ID=<your-desktop-client-id>` to `~/Library/Application Support/Omi/.env`.
2. Keep that file local with owner-only permissions. Do not add it to Git.
3. If you use the downloaded credentials JSON, place it at `~/Library/Application Support/Omi/google-desktop.json`. It must contain the same client ID as `.env`; the optional client secret is not required for a PKCE desktop client.
4. Sign in from Omi’s Profile settings and approve the requested Google Drive app-data permission in the browser.

The OAuth client ID and any downloaded credential JSON belong in local configuration or a secure secret store, never in this repository. If Google sign-in fails, confirm that the client is a **Desktop app**, the Drive API is enabled in the Google Cloud project, and the selected account completed consent. Sign out and sign in again after rotating or replacing OAuth credentials.

The Android companion uses a separate Google OAuth client registered for its Android package and signing certificate. Expo Go does not provide the native Google sign-in module; use a native companion build. See [`companion/README.md`](companion/README.md) for the phone setup details.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `listen EADDRINUSE ... 8081` | Metro is already running. Reuse it, or stop the old Metro process before starting another. For Expo, use `npm start -- --port 8082`. |
| `java` not found / Gradle cannot find Java | Install Java 17, set `JAVA_HOME`, open a new Terminal, and confirm `java -version` works. |
| Gradle cannot find Android SDK | Install the required SDK platform/build tools, set `ANDROID_HOME`, and confirm `adb version` works. |
| `adb: device unauthorized` | Unlock the phone, accept the USB debugging prompt, then retry. For wireless debugging, pair from Android’s Wireless debugging screen first. |
| Simulator says `.app` file does not exist | The simulator install command ran before a successful iOS build. Build the app first and use the actual product path printed by Xcode. |
| `python3 companion/host.py` says file not found | Run `cd` into the cloned Omi repository first; `companion/host.py` is relative to that root. |
| `Error opening bundle ... main.jsbundle` | The app bundle is missing its JavaScript bundle. Build with `FORCE_BUNDLING=YES`, confirm `Contents/Resources/main.jsbundle` exists, and open the `.app` produced by that same build. A Debug app that is not bundled needs Metro running. |
| Phone says the computer timed out | Confirm the host process is running, use the current pairing key, check network/firewall access, and verify the address is reachable from the phone. |
| Phone and Mac are on different networks | Local QR pairing will not cross the internet. Set up a private VPN/HTTPS route as described above. |
| Google chat sync is unavailable | Sign in with the same Google account on the Mac and phone, enable Drive API in the OAuth project, and approve the Drive app-data scope. Sync uses Google Drive; it does not use an Omi cloud account. |
| Ollama cannot be reached | Open Ollama on the host, check `ollama list`, and confirm the selected model is installed and the host can reach Ollama. |
| A model answers but cannot edit code | The model or agent may not support tool use. Configure a coding agent/tool-capable model and choose the workspace. |
| Mini Fn release only leaves a draft or does not start work | Keep Mini visible, grant microphone and speech-recognition permissions, select a working model, and make sure Omi is not already waiting on another task or approval. The main-chat mic button only fills a draft. |
| Image generation says the provider is unavailable | Add an OpenAI API key and verify that the account can use image generation. Image generation is not included in local model hosting. |
| Omi opens a page but cannot read its text | Grant Accessibility access and try the visible page again. Some apps and websites do not expose their content through macOS Accessibility; sign-in and secure fields remain yours to handle. |
| Google sign-in fails with an OAuth client error | Use a Google OAuth client of type **Desktop app**. Make sure `.env` and `google-desktop.json` use the same client ID; the PKCE flow does not require a client secret. |
| Build fails in a Swift file | Capture the first Swift `error:` line; the final Xcode exit code alone is not enough to identify the cause. |
| Chrome or Safari automation is denied | Open **System Settings → Privacy & Security → Automation** and enable the requested browser permission for Omi. Relaunch Omi if macOS keeps showing the old permission state. |

For a useful bug report, include the macOS/Android/iOS version, Omi commit or release, exact command, the first relevant error, and steps to reproduce. Remove API keys, pairing codes, personal chat text, and other secrets first.

## Repository map

| Path | Contents |
| --- | --- |
| [`App.tsx`](App.tsx) | macOS chat, settings, model selection, and Mini UI |
| [`models.ts`](models.ts) | Model providers, requests, and secure preferences |
| [`macos/`](macos/) | Xcode workspace and Swift native integrations |
| [`agent/`](agent/) | Local terminal coding agent and setup guide |
| [`companion/expo/`](companion/expo/) | Expo and React Native Android/iOS application |
| [`companion/`](companion/) | Pairing host, launchers, connection guide, and screen tools |
| [`skills/`](skills/README.md) | Markdown playbooks for common Omi development tasks |
| [`__tests__/`](__tests__/) | JavaScript/TypeScript tests |
| [`promo/omi-explainer/`](promo/omi-explainer/) | Overview video, poster, narration, and subtitles |
| [`promo/omi-micro-ad/`](promo/omi-micro-ad/) | Short Omi promo video |

## Contributing

Contributions that improve reliability, accessibility, documentation, and platform support are welcome. Before making a change:

1. Read [`CONTRIBUTING.md`](CONTRIBUTING.md).
2. Search for an existing issue or open one with a clear description.
3. Keep the change focused and avoid committing credentials, local settings, generated build folders, or personal data.
4. Run the checks relevant to the files you changed and report the exact commands and results.
5. Include screenshots or a short recording for visible UI changes when practical.
6. Open a pull request with the problem, approach, limitations, and verification notes.

Useful project links:

- [Browse issues](https://github.com/dhruvmishrath-debug/omi-/issues)
- [Report a bug or request a feature](https://github.com/dhruvmishrath-debug/omi-/issues/new)
- [Read the contribution guide](CONTRIBUTING.md)
- [Browse Omi task skills](skills/README.md)
- [View releases and downloads](https://github.com/dhruvmishrath-debug/omi-/releases)
- [Star Omi](https://github.com/dhruvmishrath-debug/omi-/stargazers)

## License

Omi is distributed under the [Apache License 2.0](LICENSE). See the license file for permissions, conditions, and limitations.
