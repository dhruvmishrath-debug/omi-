---
name: omi-bug-fix
description: Diagnose and fix a specific Omi bug with a small change and evidence-based reporting.
---

# Fix an Omi bug

1. Restate the observed failure and the expected behavior.
2. Reproduce it when the environment allows. If it cannot be reproduced, trace the code path and state that limitation.
3. Find the smallest responsible layer: UI state, React Native bridge, Python host, Swift integration, or model request.
4. Check nearby platform-specific behavior and error paths. Keep user data, provider keys, and local configuration safe.
5. Make the narrowest fix that resolves the cause. Avoid unrelated cleanup.
6. Run the most relevant check when requested or required by the task. Report the exact command and result; never claim a check passed if it was not run.

In the handoff, summarize the cause, changed files, verification, and any remaining limitation.
