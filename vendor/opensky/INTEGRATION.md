# OpenSky source included with Omi

Omi vendors the OpenSky Python engine source from
[`Abhishek764/opensky`](https://github.com/Abhishek764/opensky) at revision
`b832c694da175bb04e7f548647009b7e4601c518`. The upstream MIT license is kept in
this directory. `UPSTREAM-README.md` is the upstream project documentation.

## Omi integration

Omi's macOS Live Desk launches this engine through an isolated Python environment,
shows its progress in Omi, accepts typed instructions while a task is running, and
stops the task on request. It accepts loopback model endpoints only (Ollama or
LM Studio); screenshots and task text are therefore not sent to a hosted provider
by this feature. Omi asks once per app session before ordinary desktop control;
the engine's sensitive actions still pause for confirmation. Double-Escape and
manual mouse/keyboard takeover are monitored while a task runs. The microphone and
OpenSky's always-on listener are not started.

The first-time setup needs Python 3.10+ and downloads the OpenSky dependencies into
`~/Library/Application Support/Omi/OpenSky/`; it does not install the separate
OpenSky desktop app. macOS may require Screen Recording and Accessibility access for
the process, and Input Monitoring for takeover detection. A local vision and
tool-capable model is also required. The upstream Electron UI is not copied or
required.
