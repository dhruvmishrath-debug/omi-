# Omi for Windows

This folder contains a Windows desktop shell for Omi’s local companion. It starts the Python host on `127.0.0.1`, connects the desktop UI to that host, and closes the host when the app exits. The current shell uses the companion’s local Ollama chat and workspace features; it does not yet provide feature parity with the macOS React Native app.

## Requirements

- Windows 10 or 11, 64-bit
- Node.js 20 or newer and npm
- Python 3.10 or newer available as `py -3` (or set `OMI_PYTHON`)
- Ollama installed and running
- A model downloaded in Ollama, such as `llama3.2:3b`

## Run from source

From PowerShell, at the Omi repository root:

```powershell
py -3 -m pip install -r .\companion\requirements.txt
ollama pull llama3.2:3b
cd .\windows\omi-desktop
npm install
$env:OMI_MODEL = "llama3.2:3b"
npm start
```

The first launch may ask Windows Firewall about local access. The desktop shell only connects to the host on this computer. Keep the listener local; the shell uses an ephemeral loopback port. Do not forward it to the public internet.

## Build the installer

```powershell
cd .\windows\omi-desktop
npm install
npm run dist
```

The installer is written to `windows\omi-desktop\dist\Omi-Setup-1.0.0.exe`. Python 3 and Ollama remain separate system requirements; the installer includes Omi’s host and UI files.

## Change the default model or Python executable

```powershell
$env:OMI_MODEL = "your-installed-model"
$env:OMI_PYTHON = "C:\Path\To\python.exe"
npm start
```

The application reads the model name at launch. Use `ollama list` to see installed model IDs.

## Desktop features

- Use **Ctrl N** to start a chat and **Ctrl K** to search titles and messages. Enter submits and Shift Enter adds a line. Stop requests cancellation. In-flight Ollama inference can continue until its HTTP request returns.
- Create a folder in the sidebar. Select it before starting a chat, or use the conversation header to move an existing chat. Folders organize chat titles locally. They do not grant filesystem access. Legacy chats without origin metadata remain under Unclassified. Only the wireless host marks new conversations as phone chats.
- In Settings, choose a home companion, layout and theme. Check Ollama lists available models from the local service and changes the model for this session. No model is downloaded.
- Mini switches to an always-on-top compact window. Expand restores the previous bounds.
- In Ask, try “open YouTube then open Gmail”. Omi displays the destinations for approval before handing them to your browser. This shortcut cannot send messages or verify playback.
- The Python host listens on an allocated loopback port. The Electron main process passes the session key to its own window over IPC. Persistent folder and appearance settings use the Electron user data directory independently of the port.

## Current limits

This is the first Windows desktop shell around Omi Companion, not a full port of all native macOS tools. macOS-only features such as AppleScript automation, Keychain, native dictation, and the floating mini avatar are not included. Windows screen capture/control and phone-to-PC access over the public internet need a separate secure relay and consent flow; they are not enabled by this local shell.


## Packaging checks

Run `node --test windows/omi-desktop/startup.test.cjs` from the repository root. These tests simulate the local startup handshake and check package inputs. On a Windows PC, also verify the NSIS installer, first launch, local chat, an explicitly selected test folder in Plan and Code modes, and shutdown. Python and Ollama are separate prerequisites. The Mac Mini, Fn integration and native Apple automation are not included.


For an offline renderer smoke test with an existing Chrome installation, pass the path to its executable as the first argument to `python windows/omi-desktop/browser-smoke.py` from the project root. Use `npm run dist -- --x64` in the Windows shell directory on a provisioned Windows builder. Verify the resulting installer with Authenticode and test on a clean PC before publishing. The shell does not package Python, Ollama or model weights.

On a provisioned Windows signing builder, use `./prepare-release.ps1` to run the Node checks, build the x64 NSIS installer with publishing disabled, verify Authenticode status for the installer and executable, and print a SHA-256 hash. It expects dependencies, build caches and signing to be prepared separately. It will stop on an existing installer or invalid signature. A clean Windows install and launch test is still required.
