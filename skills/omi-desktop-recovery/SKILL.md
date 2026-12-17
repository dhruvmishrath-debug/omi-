---
name: omi-desktop-recovery
description: Recover when a desktop task hits a macOS permission error or an action cannot be verified.
---

# Recover a desktop task

- Use the existing Omi session approval and check macOS permissions before starting screen capture or simulated input.
- Open an explicitly named app directly. For a simple browser search, send the search URL to the named browser if Accessibility is unavailable.
- If a task needs missing access, stop and name the exact settings the user needs to open. Retry only after checking the permissions again.
- When a click, scroll, or navigation has an unexpected result, inspect the current state before choosing another action. Avoid repeating the same attempt without new evidence.
- Turn recurring failures into a specific recovery rule once the cause is understood. Record the symptom, cause, and successful recovery. Keep permission requirements in force.
