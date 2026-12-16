# Desktop engine source

This directory contains the Freefall Python engine source from
[`walidboulanouar/freefall`](https://github.com/walidboulanouar/freefall), revision
`307266048d244255a2cdff363296aaa06a07025c`. The upstream MIT notice is kept in
[`LICENSE`](LICENSE); the upstream README is preserved as `README.upstream.md`.

Omi runs the engine in its own isolated Python environment, with a local
Ollama-compatible vision endpoint and Omi's confirmation/progress bridge. The
engine is selected as **Omi Flow** under Settings → Computer Use. It shares the
same single desktop task slot as Omi Vision: the two engines never inject input
at the same time. Omi does not launch the standalone Freefall app, enable its
microphone, or use its cloud providers.

The first setup installs the pinned Python dependencies from the included
`pyproject.toml` into `~/Library/Application Support/Omi/OpenSky/`. A local
vision model and macOS Screen Recording, Accessibility, and Input Monitoring
permissions are required for live desktop control.
