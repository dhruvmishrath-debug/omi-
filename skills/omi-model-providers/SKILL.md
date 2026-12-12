---
name: omi-model-providers
description: Configure or troubleshoot local and hosted AI models in Omi without exposing provider credentials.
---

# Omi model providers

1. Determine whether the provider is local (such as Ollama) or hosted, and which app surface makes the request.
2. Verify the provider endpoint, model identifier, authentication path, and whether the chosen model supports required tool calls.
3. Keep API keys in the platform secure store or process environment. Never print, commit, or copy them into phone sync payloads.
4. Explain local compute and hosted provider billing separately. A local model avoids provider API fees but still uses the computer’s resources.
5. For phone-to-Mac chat, confirm whether requests execute on the phone or on the paired Mac. Do not imply the phone can use a Mac model while disconnected.
6. Test a minimal completion before debugging workspace tool use.

Report the exact provider/model configuration needed, without asking users to share secrets in chat.
