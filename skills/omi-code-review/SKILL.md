---
name: omi-code-review
description: Review Omi changes for regressions, security issues, and platform-specific bugs without rewriting the patch.
---

# Review Omi code

1. Read the full diff and the surrounding implementation. Identify the affected platforms and data flow.
2. Look for reproducible defects: crashes, incorrect state, unsafe permissions, credential exposure, broken pairing, or unsupported platform APIs.
3. Prioritize findings by severity and cite exact files and line numbers. Explain the triggering scenario and consequence.
4. Distinguish confirmed bugs from questions or optional improvements.
5. If you find no issues, say so and list what you did and did not inspect.

Do not edit files during a review unless the user asks for fixes.
