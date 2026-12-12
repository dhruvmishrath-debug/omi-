# Omi

**A local-first AI assistant for macOS, with a React Native companion for Android and iOS.** Chat with local or hosted models, plan work, and use a coding agent in a folder you choose.

[![Watch the Omi demo](promo/omi-explainer/poster.png)](promo/omi-explainer/omi-explainer-60s.mp4)

[Watch the 60-second demo](promo/omi-explainer/omi-explainer-60s.mp4) · [Transcript](promo/omi-explainer/narration.txt) · [Subtitles](promo/omi-explainer/omi-explainer.srt)

[![GitHub stars](https://img.shields.io/github/stars/dhruvmishrath-debug/omi-?style=social)](https://github.com/dhruvmishrath-debug/omi-/stargazers)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)
[![macOS](https://img.shields.io/badge/macOS-14%2B-black)](https://github.com/dhruvmishrath-debug/omi-)
[![React Native](https://img.shields.io/badge/React_Native-companion-61dafb)](companion/README.md)

If Omi is useful to you, [give the repository a star](https://github.com/dhruvmishrath-debug/omi-/stargazers). Stars help other developers discover the project. Issues, ideas, and pull requests are welcome.

## What Omi can do

- **Ask** a connected model questions and continue conversations in named chats.
- **Plan** work by having the coding agent inspect a selected project without editing it.
- **Code** in a selected workspace with a local terminal agent or a supported coding CLI.
- **Build and debug projects:** use the workspace Files tab to preview text/code, the Terminal tab to run approved build or test commands, and the Browser tab to open a local development URL in Chrome or Safari.
- **Choose a model:** run a local Ollama model, or connect a provider using your own API key.
- **Use the desktop Mini:** dictate or type, switch chats, and review replies in a floating window.
- **Work from your phone:** pair the Android or iOS companion to view chat history, send prompts to the Mac, and optionally use the Mac screen and cursor.
- **Automate and control:** schedule read-only workspace checks, search Chrome or Safari tabs, open supported apps, and use supported macOS controls.

Omi is a community preview. It does not currently provide Omi accounts, cloud chat sync, or a built-in internet relay. Phone-to-Mac QR pairing is for the same private Wi-Fi. For separate networks, use a private HTTPS or VPN connection such as Tailscale. Remote computer tasks require the Mac to be awake, online, and running Omi.

## Quick start: macOS

### Requirements

- macOS 14 or later
- Xcode 16.1 or later, opened once to install its components
- Node.js 20.19.4 or later and npm
- Ruby with Bundler
- Python 3.9 or later for the coding agent

### Build and launch

```sh
git clone https://github.com/dhruvmishrath-debug/omi-.git
cd omi-
npm ci
bundle install
(cd macos && bundle exec pod install)
npm start
```

In a second Terminal window, from the same project directory:

```sh
npm run macos -- --scheme Omi-macOS --no-packager
```

Or open `macos/Omi.xcworkspace` in Xcode, select **Omi-macOS → My Mac**, and click **Run**. If Xcode cannot find Node, set `NODE_BINARY` in your local `macos/.xcode.env.local` to the path printed by `command -v node`.

To build and launch with JavaScript bundled:

```sh
xcodebuild -workspace macos/Omi.xcworkspace -scheme Omi-macOS \
  -configuration Debug -derivedDataPath macos/build FORCE_BUNDLING=1 build
open macos/build/Build/Products/Debug/Omi.app
```

## Connect a model

### Local model (no provider API fee)

Install [Ollama for macOS](https://ollama.com/download/mac), then download a model your Mac can run:

```sh
ollama pull qwen2.5-coder:7b
```

In Omi, open **Settings → Models → Find installed local models** and choose **Use in Omi**. Local inference uses your Mac’s memory and compute. Larger models need more memory and may respond more slowly.

### Hosted model

Open **Settings → Models → Add a model provider**, enter your provider’s API key, load or enter a model ID, then save and test the connection. Omi stores provider keys in macOS Keychain. Prompts and the project context needed for a task are sent to the provider you choose, whose own pricing and data policies apply. Supported choices include OpenAI, Anthropic, Gemini, Groq, Grok, OpenRouter, NVIDIA, OpenCode, Ollama, and compatible endpoints.

## Use Ask, Plan, and Code

| Mode | Use it for | Example |
| --- | --- | --- |
| **Ask** | Questions, explanations, and supported desktop actions | “Explain what this error means.” |
| **Plan** | Inspecting a selected project and proposing steps | “Review this project and list the files involved in startup.” |
| **Code** | Making changes in the selected workspace with the coding agent | “Fix the empty state and explain the change.” |

Choose a workspace before asking Omi to inspect or edit project files. Code mode may run commands with your user account’s permissions; review Omi’s approval settings and use a workspace you trust.

The **Files** panel previews text files in the selected workspace. The **Terminal** panel runs a command from that folder and asks for approval before execution; a command can still access other files on your Mac. For a website, start its development server in Terminal and enter its local URL in **Browser** to preview it in Chrome or Safari.

## Use Omi Companion

The Expo app runs on Android and iOS. Install it from source or use Expo Go for development. The phone companion can read the paired computer’s chats, send prompts to its model, and optionally show the Mac screen and cursor controls.

1. Follow the [phone and companion guide](companion/README.md) to install dependencies and start the app.
2. On the Mac, open **Omi → Settings → General → Pair a phone → Show QR**.
3. On the phone, open Omi Companion and scan the QR. Keep both devices on the same private Wi-Fi for local pairing.

The guide also covers APK builds, Windows host preview, private HTTPS pairing, and Android screen mirroring. These are separate setup paths; Omi does not yet relay phone commands through a hosted Omi cloud service.

## Privacy and permissions

- Model provider API keys are stored in macOS Keychain and are not included in history exports.
- Chat history is stored on the computer. The companion host keeps a separate local history that the Mac app can display.
- Screen sharing and computer input are optional. Enable them only when needed and grant macOS Screen Recording or Accessibility access when prompted.
- Browser and app control depend on macOS Automation and Accessibility permissions.
- Hosted model providers receive the prompts and context needed to answer your request. Review the provider’s privacy and billing terms.

## Omi skills and playbooks

This repository includes reusable Markdown playbooks for common Omi tasks. Start at [`skills/README.md`](skills/README.md) to browse project discovery, bug fixing, UI work, code review, verification, documentation, and release preparation. They are reference instructions for Omi and contributors; they do not add automatic skill loading to the app.

## Project map

| Path | Contents |
| --- | --- |
| [`App.tsx`](App.tsx) | macOS chat, settings, models, permissions, and desktop Mini |
| [`models.ts`](models.ts) | Model providers, requests, and secure preferences |
| [`macos/`](macos/) | Xcode project and Swift integrations |
| [`agent/`](agent/) | Local terminal coding agent and its guide |
| [`companion/`](companion/) | Expo companion, local host, pairing, and screen controls |
| [`skills/`](skills/) | Reusable Markdown task playbooks |
| [`__tests__/`](__tests__/) | App and model tests |
| [`promo/omi-explainer/`](promo/omi-explainer/) | Demo video, transcript, subtitles, and source |

## Contributing

Bug reports and focused improvements are welcome. Before opening a pull request, read [`CONTRIBUTING.md`](CONTRIBUTING.md), describe the change, and include the checks you ran. Keep credentials, local configuration, and generated build files out of commits.

- [Browse open issues](https://github.com/dhruvmishrath-debug/omi-/issues)
- [Request a feature](https://github.com/dhruvmishrath-debug/omi-/issues/new)
- [View the contribution guide](CONTRIBUTING.md)
- [Star Omi on GitHub](https://github.com/dhruvmishrath-debug/omi-/stargazers)

## License

Omi is released under the [Apache License 2.0](LICENSE).
