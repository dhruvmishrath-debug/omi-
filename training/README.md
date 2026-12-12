# Omi Local v1

Omi Local v1 is a LoRA fine-tune of Llama 3.2 3B Instruct. The synthetic dataset covers Hinglish app launches, Finder paths, browser searches, and Chrome and Safari tabs. No chat history, contact names, or personal files are read during training.

Build from the app directory with Python 3.12, Apple Silicon, and Ollama. Generated data, weights, and logs live in `training/build/`.

```sh
uv venv --python 3.12 training/.venv
uv pip install --python training/.venv/bin/python mlx-lm==0.32.2
training/.venv/bin/python training/prepare_data.py
training/.venv/bin/mlx_lm.lora \
  --config training/lora_config.yaml \
  --model mlx-community/Llama-3.2-3B-Instruct-4bit \
  --data training/build/data --train --test --mask-prompt \
  --num-layers 8 --batch-size 2 --iters 80 --learning-rate 0.000025 \
  --steps-per-eval 20 --save-every 20 --val-batches -1 --test-batches -1 \
  --adapter-path training/build/adapters-v2 --seed 42
training/.venv/bin/mlx_lm.fuse \
  --model mlx-community/Llama-3.2-3B-Instruct-4bit \
  --adapter-path training/build/adapters-v2 --save-path training/build/fused
training/.venv/bin/python training/prepare_ollama.py
ollama create omi-local:v1 -f training/Modelfile
```

In Omi, open **Settings → Models → Find installed local models** and choose `omi-local:v1`. Omi shows the interpreted command before running it. Ask and Code still use Omi's existing chat and workspace tools.

Base model and license information are available on the [model page](https://huggingface.co/mlx-community/Llama-3.2-3B-Instruct-4bit).
