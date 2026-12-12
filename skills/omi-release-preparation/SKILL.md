---
name: omi-release-preparation
description: Prepare a clean Omi commit or release with accurate docs and a reviewable Git state.
---

# Prepare an Omi release

1. Inspect branch, remote, status, diff, and recent history before staging anything.
2. Preserve user changes. Stage only files related to the requested release.
3. Review the README, companion guide, changelog, and contribution docs for claims that no longer match the code.
4. Run only the checks requested or required for the change; report all skipped checks and blockers.
5. Use a concise commit message that describes the actual work. Confirm the target branch and remote before pushing.
6. After a push, verify the remote branch contains the new commit and report its hash and link.

Do not force-push, rewrite shared history, or publish a release artifact unless the user explicitly requested that action.
