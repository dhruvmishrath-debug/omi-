# Omi for macOS

Omi is a desktop AI assistant for working with a project folder on your Mac. Ask a question about your code, get a read-only review, or let the coding agent edit files and run commands. Use a local model through Ollama or connect a hosted model with your own API key.

[![Watch the one-minute Omi demo](promo/omi-explainer/poster.png)](promo/omi-explainer/omi-explainer-60s.mp4)

**[Watch the 60-second demo](promo/omi-explainer/omi-explainer-60s.mp4)** · [Read the transcript](promo/omi-explainer/narration.txt) · [Download subtitles](promo/omi-explainer/omi-explainer.srt)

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
| Ask | Chats with the selected model | “Explain what a Git worktree is.” |
| Plan | Uses read-only tools to inspect the selected workspace | “Review the changes and list possible regressions.” |
| Code | Runs the coding agent in the chosen workspace to edit files or run commands | “Fix the empty-state label and run its test.” |

## Other things you can do

- **Choose permissions.** The composer offers **Ask for approval**, **Approve for me**, and **Full access**. These control Omi’s prompts for supported actions. Code mode can run shell commands with your user account’s access, so choose a workspace you trust.
- **Work with multiple models.** Connect at least two models and enable **Let connected models work together** in Settings. Omi can split analysis into assignments and combine replies. Code mode uses one provider for workspace changes.
- **Schedule a review.** Open **Automations → New automation**, choose a workspace, enter a prompt, and choose an interval. Omi runs read-only checks while the app is open, saves the latest result, and catches up once after a missed interval.
- **Use Mac shortcuts.** Dictate a prompt, open a supported app or website, or prepare a FaceTime call and confirm the recipient before dialing. The floating Mini gives quick access to the composer and voice controls.
- **Use the terminal agent directly.** Run `./agent/myagent doctor` to check your setup. See the [agent guide](agent/README.md) for terminal commands, providers and permission modes.

## How it works

The React Native and TypeScript interface collects the request, selected model, workspace and mode. Ask sends recent chat context to the model. For workspace Plan and Code requests, a Swift bridge starts the bundled Python agent with the selected provider. The agent gives tool results back to the model until it has an answer or reaches its step limit. You can also select an installed OpenCode CLI as an alternative backend.

| Where to look | What you’ll find |
| --- | --- |
| [App.tsx](App.tsx) | Chat, model setup, permissions and scheduled checks |
| [models.ts](models.ts) | Model discovery, provider requests, chat context and saved settings |
| [macos/](macos/) | Xcode project and Swift integrations for windows, speech, Keychain and app launches |
| [agent/](agent/) | Python workspace agent, terminal entry point and tests |
| [__tests__/](__tests__/) | App and provider tests |
| [promo/omi-explainer/](promo/omi-explainer/) | Demo video, transcript, subtitles and rendering source |

## Contribute

Have a fix or an idea? Open an [issue](https://github.com/dhruvmishrath-debug/omi-/issues) to discuss it, or submit a pull request against `main` for maintainer review. The [contribution guide](CONTRIBUTING.md) explains repository access, branches, checks and how to request a review.

Omi is licensed under the [Apache License 2.0](LICENSE).
