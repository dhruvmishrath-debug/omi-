#!/usr/bin/env python3
"""Omi's local-only adapter for the vendored OpenSky computer-use engine."""
from __future__ import annotations

import json
import os
import re
import sys
from urllib.parse import urlparse


def emit(kind: str, **values) -> None:
    print(json.dumps({"type": kind, **values}, ensure_ascii=False), flush=True)


class OmiOverlay:
    """Send OpenSky pointer cues to Omi's always-on-top desktop overlay."""

    def _send(self, op: str, **args) -> None:
        emit("overlay", op=op, args=args)

    def point(self, x: int, y: int, label: str = "") -> None:
        self._send("point", x=x, y=y, label=label)

    def pulse(self, x: int, y: int) -> None:
        self._send("pulse", x=x, y=y)

    def annotate(self, shape: str, geom: dict, text: str, color: str) -> None:
        self._send("annotate", shape=shape, geom=geom, text=text, color=color)

    def say(self, text: str) -> None:
        self._send("say", text=text)

    def clear(self) -> None:
        self._send("clear")

    def style(self, background: str | None, color: str | None) -> None:
        self._send("style", background=background, color=color)


def main() -> int:
    # One JSON config line is passed over stdin, never in process arguments.
    try:
        config = json.loads(sys.stdin.readline())
        prompt = str(config.get("prompt", "")).strip()
        base_url = str(config.get("base_url", "")).strip()
        model = str(config.get("model", "")).strip()
        source = os.environ["OMI_OPENSKY_SOURCE"]
        parsed = urlparse(base_url)
        if parsed.scheme != "http" or parsed.hostname not in ("127.0.0.1", "localhost", "::1"):
            raise ValueError("Live Desk accepts only a local Ollama/LM Studio endpoint. No screen data was sent.")
        if not prompt or not model:
            raise ValueError("Enter a desktop task and choose a local vision model in Omi.")
        sys.path.insert(0, source)

        from opensky.actions import Executor
        from opensky.agent import Agent
        from opensky.config import Config
        from opensky.llm import make_client
        from opensky.screen import capture
        from opensky.safety import ACTION_TOOLS
        from opensky.tools import ToolBox, ToolResult

        cfg = Config(provider="ollama", model=model, base_url=base_url)
        client = make_client(cfg)

        agent_ref = {"agent": None}
        one_shot = bool(re.search(r"\bonce\b|\bone\s+(?:click|action|time)\b", prompt, re.IGNORECASE))

        class OmiToolBox(ToolBox):
            def __init__(self):
                super().__init__(Executor(mouse_speed=0.1), capture=lambda: capture(1280, True), overlay=OmiOverlay())
                self.action_count = 0

            def call(self, name, args):
                if name in ACTION_TOOLS:
                    if one_shot and self.action_count:
                        if agent_ref["agent"] is not None:
                            agent_ref["agent"].stop()
                        return ToolResult("Stopped: the user requested one action only.", ok=False)
                    result = super().call(name, args)
                    self.action_count += 1
                    if one_shot and agent_ref["agent"] is not None:
                        # Honor one-shot tasks even when a small model keeps
                        # proposing more clicks after the requested one.
                        agent_ref["agent"].stop()
                    return result
                return super().call(name, args)

        def confirm(description: str) -> bool:
            emit("confirm", text=description)
            reply = json.loads(sys.stdin.readline() or "{}")
            allowed = reply.get("allow") is True
            if not allowed and agent_ref["agent"] is not None:
                # A declined desktop action must end the run. Otherwise the
                # model may immediately propose the same action again.
                agent_ref["agent"].stop()
            return allowed

        toolbox = OmiToolBox()
        agent = Agent(
            client,
            model,
            toolbox,
            max_steps=18,
            keep_screenshots=1,
            settle_seconds=0.5,
            # Require an Omi confirmation for every input action. The model is
            # small/local and the user should see each click or keystroke.
            confirm=confirm,
            # The Omi task-level approval authorizes ordinary navigation and
            # clicks. OpenSky still asks Omi before sensitive actions.
            confirm_all=False,
            on_event=lambda kind, text: emit(kind, text=text),
            instructions=("Follow the user's task literally. A one-click or one-action request means exactly one action; "
                          "then stop and report it. Never repeat a click or key action just because the screen looks unchanged."),
        )
        agent_ref["agent"] = agent
        emit("status", text="Starting local desktop task")
        answer = agent.run(prompt)
        if one_shot and toolbox.action_count == 1:
            answer = "Completed the requested single action."
        emit("finished", answer=answer)
        return 0
    except Exception as error:  # return a concise actionable error to Omi
        emit("error", text=f"{type(error).__name__}: {error}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
