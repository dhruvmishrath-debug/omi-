# Omi `myagent` — free terminal agent, like OpenCode

`myagent` is a local-first terminal coding assistant for the Omi project. It uses Omi's identity and whichever backend you select.

**The goal: free by default, your API key if you want a famous model.**

- **No money?** Use a free open model on your own Mac with Ollama or llama.cpp. No API key, no subscription, no payment to Omi. This is the default.
- **Have money for a big model?** Add *your own* API key for OpenAI, Claude (Anthropic), Gemini, Grok, Groq, OpenRouter, NVIDIA, DeepSeek, Mistral, Together, Fireworks, OpenCode Console, or any OpenAI-compatible endpoint. That provider bills your account; Omi never charges you itself.

The same agent runs in two places:

1. **Inside the Omi app** — choose a workspace, pick any connected model (free local or BYOK), and use **Code** mode. Omi asks once for approval, then launches this agent for you. **Plan** mode is read-only.
2. **In Terminal** — `./myagent ...` as below, replies in your shell like OpenCode and other terminal agents.

## Quick start (macOS)

1. Install [Ollama](https://ollama.com/) and start it.
2. From this directory, run:

   ```sh
   ./myagent doctor
   ./myagent models
   ./myagent pull qwen2.5-coder:7b
   ./myagent --provider ollama --model qwen2.5-coder:7b --workspace /path/to/project --mode ask chat
   ```

   `pull` downloads a model and can require multiple GB. `models` lists models already served by your configured backend. Pick a model your Mac can run; response speed and coding quality depend on model size and available memory.

3. To make the command available from any terminal, install it in a virtual environment:

   ```sh
   python3 -m venv ~/.omi-agent/venv
   ~/.omi-agent/venv/bin/pip install .
   ~/.omi-agent/venv/bin/myagent init
   ```

   Add `~/.omi-agent/venv/bin` to your shell `PATH` if desired. Or use `./myagent` directly from this directory.

## Modes and tool safety

- `--mode ask` (default) asks before each tool action, including reads.
- `--mode plan` only exposes read-only project and Git tools.
- `--mode auto` allows file edits after showing a diff. Deletion asks first. Shell commands and test commands always ask, since shell access is not sandboxed and may affect files outside the project.
- File paths are constrained to the chosen project directory; credentials and hidden configuration paths are blocked. The agent does not provide unrestricted access to the whole Mac.
- Stop an interactive chat with `/exit`. Use `--resume` to continue that workspace's local session history.

Cloud provider keys are read from environment variables (for example `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`); `myagent` does not store those keys in its config. Omi's app model settings save API keys in the macOS Keychain, and the app passes the selected model's key to this agent in its process environment only.

Bring-your-own-key examples in Terminal:

```sh
export OPENAI_API_KEY=...        # or ANTHROPIC_API_KEY, XAI_API_KEY (Grok), GEMINI_API_KEY, ...
./myagent --provider openai --model gpt-5.6 --workspace /path/to/project --mode auto chat "Add a login page"
./myagent --provider anthropic --model claude-sonnet-5-5 --workspace /path/to/project --mode plan chat "Review this project"
./myagent providers             # list every backend and its key variable
```

## Omi app integration

Settings → Models → **Use Omi for free on this Mac** finds installed Ollama models in one tap (no key). Adding any provider there — free local or BYOK cloud — makes it available in chat, in **Code** mode (terminal agent edits files / runs commands in the chosen workspace), and in **Plan** mode / workspace review (read-only tools). OpenCode CLI remains available as an alternative Code backend using its own configured model.

`--yes` (also `OMI_AGENT_YES=1`) approves tool actions without a terminal prompt. Only use it when you — or the Omi app's approval dialog — have already approved that workspace run. Without it, non-interactive runs are denied by default.

## Tests

Run the safety and workspace checks with:

```sh
python3 -m unittest discover -s . -p 'test_*.py'
```
