---
name: omi-project-map
description: Get oriented in the Omi repository before implementing a feature or investigating where behavior lives.
---

# Omi project map

1. Read the root `README.md`, relevant package manifests, and any nearby `AGENTS.md` or contributor instructions.
2. Identify which surface owns the behavior: `App.tsx` and `models.ts` for macOS UI/model flows; `macos/` for native Swift integrations; `companion/MobileApp.tsx` and `companion/expo/` for Android/iOS; `companion/host.py` for the computer companion host; `agent/` for workspace coding tasks.
3. Trace the request from the user-facing control through state, bridge/API, and persistence. Search for the actual handler before editing.
4. Check the current Git diff and preserve unrelated user changes.
5. Report the relevant files and any platform-specific constraints before proposing broad changes.

Do not infer that a feature exists from README wording alone. Verify it in the implementation.
