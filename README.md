# Omi for macOS

Omi is a macOS AI assistant with a React Native phone companion. Ask questions, plan work, or edit a project with a coding agent. Use Ollama locally or connect a hosted model with your own API key.

[![Watch the one-minute Omi demo](promo/omi-explainer/poster.png)](promo/omi-explainer/omi-explainer-60s.mp4)

**[Watch the 60-second demo](promo/omi-explainer/omi-explainer-60s.mp4)** · [Read the transcript](promo/omi-explainer/narration.txt) · [Download subtitles](promo/omi-explainer/omi-explainer.srt)

## Phone and desktop

| Platform | How to run Omi |
| --- | --- |
| macOS | Build the desktop app with Xcode. Follow the setup below. |
| Android | Install a standalone Expo APK or open the project in Expo Go. |
| iPhone | Open the companion in Expo Go or build the React Native app with Xcode. |
| Windows | Run the Python companion host and open its local browser interface. |

To pair over Wi-Fi, open **Omi → Settings → General → Pair a phone** on the Mac and scan its QR in Omi Companion. The **Phone** row on the Mac shows live phone drafts and searches when enabled. Open the corresponding chat to see sent messages and replies.

Turn on **Share this Mac’s screen** before generating a QR to view and control the Mac from the phone. Use **Android wireless mirroring** on the same settings page to open your Android screen in a separate scrcpy window.

[Phone setup, APK build, Windows host, and wireless mirroring](companion/README.md)

## Run Omi on your Mac

This repository contains the source for the desktop preview. To build it, use a Mac with macOS 14 or later and a compatible installation of **Xcode 16.1 or later**. Open Xcode once to finish installing its components. You’ll also need **Node.js 20.19.4 or later** with npm, **Ruby with Bundler**, and **Python 3.9 or later** for the coding agent.

**1. Download the source and install dependencies.** From Terminal, run:

```sh
git clone https://github.com/dhruvmishrath-debug/omi-.git
cd omi-
npm ci
bundle install
(cd macos && bundle exec pod install)
```

**2. Start the development server.** Leave this Terminal open so Metro can serve the app.

```sh
npm start
```

**3. Launch Omi.** In a second Terminal, change to the same `omi-` directory and run:

```sh
npm run macos -- --scheme Omi-macOS --no-packager
```

The first build compiles the native dependencies. If you prefer Xcode, open `macos/Omi.xcworkspace`, select **Omi-macOS → My Mac**, and click **Run**. If Xcode cannot find Node, set `NODE_BINARY` to the absolute path printed by `command -v node` in your local `macos/.xcode.env.local`.

To launch without keeping Metro open, build with JavaScript bundled:

```sh
xcodebuild -workspace macos/Omi.xcworkspace -scheme Omi-macOS \
  -configuration Debug -derivedDataPath macos/build FORCE_BUNDLING=1 build
open macos/build/Build/Products/Debug/Omi.app
```

In Mini, use the pencil to open the text composer or click the waveform to start and stop dictation. You can also hold **Fn / Globe** and release it to stop. Open the pencil afterward to review and send your draft. For Fn to work while another app is focused, macOS may require you to allow Omi to monitor keyboard events in **System Settings → Privacy & Security**. If macOS also opens its own Fn or Globe action, review that shortcut under **System Settings → Keyboard**.

## Connect a model and try a task

**Free local option.** Install and open [Ollama for macOS](https://ollama.com/download/mac). Download a model your Mac has enough memory to run. For example:

```sh
ollama pull qwen2.5-coder:7b
```

In Omi, go to **Settings → Models → Find installed local models** and click **Use in Omi** beside the model. Its name will appear in the chat model menu. Local inference uses your Mac’s memory and compute and requires no provider API key.

**Use a cloud provider.** In **Settings → Models**, click **Add a model provider**, choose a provider, enter its key, then load the available models or enter a model ID your account can use. Click **Add model and save securely**, then **Test**. Select it from the model menu in chat. Omi stores saved provider keys in macOS Keychain. Prompts and relevant project content go to the provider you select, and that provider’s pricing applies. Options include OpenAI, Anthropic (Claude), Gemini, Groq, Grok, OpenRouter and custom OpenAI-compatible endpoints.

**Try your first review.** Click **Add workspace**, select a project folder, choose **Plan** in the composer, and ask *“Where does this project start, and which file should I read first?”* Review the response, then switch to **Code** when you want Omi to make a change.

| Mode | What it does | Example |
| --- | --- | --- |
| Ask | Answers questions and starts common workspace tasks | “Create a file called notes.txt: My first note” |
| Plan | Uses read-only tools to inspect the selected workspace | “Review the changes and list possible regressions.” |
| Code | Runs the coding agent in the chosen workspace to edit files or run commands | “Fix the empty-state label and run its test.” |

## Other things you can do

- **Choose permissions.** The composer offers **Ask for approval**, **Approve for me**, and **Full access**. These control Omi’s prompts for supported actions. Code mode can run shell commands with your user account’s access, so choose a workspace you trust.
- **Add to a draft.** Use **＋** to choose Ask, Code, or Plan, attach up to six local items, choose a workspace, or open an Omi tool. The attachment strip previews images and lets you remove items before sending. Omi supports text files, CSV, selectable PDF text, folder listings, and images with a compatible model. Work starters prepare requests for the coding agent in your selected workspace.
- **Switch chats in Mini.** Open **⋯ → New chat** to start fresh, or choose a conversation under **⋯ → Recent chats**.
- **Get fast answers.** **Settings → Models → Fast answers** uses your selected model for each reply. It is on by default. With at least two connected models, you can turn it off to split analysis into assignments and combine replies. Code mode uses one provider for workspace changes.
- **Schedule a review.** Open **Automations → New automation**, choose a workspace, enter a prompt, and choose an interval. Omi runs read-only checks while the app is open, saves the latest result, and catches up once after a missed interval.
- **Use Mac shortcuts.** Dictate a prompt, open a supported app or website, or prepare a FaceTime call and confirm the recipient before dialing. Click the pencil on the floating Mini to chat with the selected model. Mini has its own draft, mode picker and approval controls. Replies appear in Mini and are saved in Omi’s chat history.
- **Open a WhatsApp chat by name.** Say or type “Open the chat with Alex in WhatsApp.” Sign in to WhatsApp for Mac and allow Omi under **System Settings → Privacy & Security → Accessibility**. Omi searches locally and opens a single matching chat. If more than one chat matches, choose one in WhatsApp or use its full name.
- **Search WhatsApp and call.** Say “Open WhatsApp and find Suzuki and call”, “Call Suzuki on WhatsApp”, or “Suzuki in WhatsApp voice call” for a voice call, or “… and make a video call” for video. Omi always asks you to confirm first, then searches WhatsApp and starts the call only if exactly one chat matches and its call button can be verified; if several chats match, none matches, or the button cannot be identified, no call is placed. A name without WhatsApp is not treated as a FaceTime recipient — `Call …` for FaceTime still needs a phone number or email.
- **Send a WhatsApp message.** Ask `Send "Hi!" to Alex Rivera in WhatsApp` with an exact chat name and confirm the recipient and text in Omi. If you use a number, it must match a chat that WhatsApp lets Omi verify. Use `Draft "Hi!" to +1 202 555 0123 on WhatsApp` to open a draft by number.
- **Control a Mac app.** Try `In Calculator, click "7"` or `In TextEdit, type "Hello"`. Omi activates a uniquely named accessibility control or types into the app’s focused editable field. For a sequence, try `In TextEdit, click "New Document" then type "Hello"` when the named button is available. macOS manages Omi’s access in **Privacy & Security → Accessibility**.
- **Open local items and search the web.** Try “Open Downloads,” “Reveal file README.md in Finder,” or “Search the web for Swift tutorials.” Relative file paths use the selected workspace. Try “Open app” followed by the name of an installed app.
- **Use Chrome or Safari.** Try “Open apple.com in Safari,” “Search Chrome for Swift tutorials,” “New tab in Safari,” or “Next tab in Chrome.” In **Settings → Browser**, choose the preferred browser for requests that leave it unspecified and check each browser’s tab connection. macOS manages tab access under **Privacy & Security → Automation**.
- **Use the terminal agent directly.** Run `./agent/myagent doctor` to check your setup. See the [agent guide](agent/README.md) for terminal commands, providers and permission modes.

## How it works

The React Native and TypeScript interface collects the request, selected model, workspace and mode. Ask sends recent chat context to the model. For workspace Plan and Code requests, a Swift bridge starts the bundled Python agent with the selected provider. The agent gives tool results back to the model until it has an answer or reaches its step limit. You can also select an installed OpenCode CLI as an alternative backend.

| Where to look | What you’ll find |
| --- | --- |
| [App.tsx](App.tsx) | Chat, model setup, permissions and scheduled checks |
| [models.ts](models.ts) | Model discovery, provider requests, chat context and saved settings |
| [macos/](macos/) | Xcode project and Swift integrations for windows, speech, Keychain and app launches |
| [agent/](agent/) | Python workspace agent, terminal entry point and tests |
| [companion/](companion/) | Expo app, local pairing, history sync, and screen control |
| [__tests__/](__tests__/) | App and provider tests |
| [promo/omi-explainer/](promo/omi-explainer/) | Demo video, transcript, subtitles and rendering source |

## Contribute

Have a fix or an idea? Open an [issue](https://github.com/dhruvmishrath-debug/omi-/issues) to discuss it, or submit a pull request against `main` for maintainer review. The [contribution guide](CONTRIBUTING.md) explains repository access, branches, checks and how to request a review.

Omi is licensed under the [Apache License 2.0](LICENSE).
