"""Run one scoped companion request using the desktop Omi coding agent."""

import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "agent"))

from myagent import Workspace, agent


def discard_progress(*_args, **_kwargs):
    pass


def main():
    mode, path, model = sys.argv[1:]
    if mode not in ("companion-plan", "companion-code"):
        raise ValueError("Unknown companion workspace mode.")
    payload = json.load(sys.stdin)
    workspace = Workspace(path, mode)
    reply = agent({"provider": "ollama", "model": model}, workspace,
                  payload["messages"], payload["prompt"], emit=discard_progress)
    print(json.dumps({"text": reply}))


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        print(json.dumps({"error": str(error)}))
