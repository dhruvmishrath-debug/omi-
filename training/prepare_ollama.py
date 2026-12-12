"""Declare the quantization mode for Ollama's MLX runtime."""

import json
from pathlib import Path


def main():
    config_path = Path(__file__).parent / "build" / "fused" / "config.json"
    config = json.loads(config_path.read_text())
    for key in ("quantization", "quantization_config"):
        if key in config:
            config[key].setdefault("mode", "affine")
    config_path.write_text(json.dumps(config, indent=2) + "\n")


if __name__ == "__main__":
    main()
