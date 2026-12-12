---
name: omi-verification
description: Select focused checks for an Omi change and report their results honestly.
---

# Verify an Omi change

1. Match checks to the changed layer: Jest for React Native state/UI, Python tests for host or agent code, TypeScript/ESLint for source issues, and Xcode/Gradle builds for native changes.
2. Prefer the smallest useful check first. Do not start expensive platform builds if a focused check can catch the issue.
3. Run checks only when the user asks for verification or the task explicitly requires it.
4. Capture the command, exit status, and relevant failure output. Separate pre-existing failures from failures caused by the patch.
5. If a toolchain, device, permission, or service is unavailable, state exactly which check could not run and why.

Never describe code as tested, built, installed, or working unless the corresponding check completed successfully.
