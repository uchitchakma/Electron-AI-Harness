<p align="left">
  <img src="public/electron-logo.svg" alt="Electron AI" width="56" />
</p>

# Electron AI Harness

An open-source, cross-platform AI agent harness built from scratch around **[Electron AI](https://github.com/uchitchakma/electron)** (304M local model) — while letting you swap in any local GGUF or OpenAI-compatible model anytime.

- **Model Repo (training, tokenizer, configs):** https://github.com/uchitchakma/electron
- **Download Electron-300M `Q8_0` GGUF (`309 MB`):** https://www.kaggle.com/datasets/uchitchakma/electron-300m-gguf
- **Docs & Training Story:** https://ucdreams.com/electron-ai/
- **Harness Page:** https://ucdreams.com/electron-ai/harness/
- **Live Browser Playground:** https://ucdreams.com/electron-ai/playground/

## Architecture

- **`crates/harness-core/`** — From-scratch Rust agent core:
  - `ModelProvider` router trait (`LocalGgufProvider` for bundled Electron AI / any `.gguf` via `llama.cpp`, plus `OpenAiCompatProvider` for Ollama, LM Studio, vLLM, OpenAI, Groq, OpenRouter, Gemini compat, etc.)
  - Workspace-scoped tools (`list_dir`, `read_file`, `write_file`, `run_command`) with path-traversal protection
  - `AgentRunner` loop emitting structured `AgentEvent` updates
- **`src/`** — Clean, Antigravity-inspired React + TypeScript + Tailwind UI (works in browser and inside Tauri 2 desktop/mobile).
- **`src-tauri/`** — Tauri 2 desktop shell connecting the UI directly to `harness-core`.

## Quick Start

### 1. Run the Rust agent core tests
```bash
cargo test -p harness-core
```

### 2. Run the UI in dev mode
```bash
npm install
npm run dev
```

### 3. Attach Electron AI 300M weights
Download the official `Q8_0` GGUF from [Kaggle](https://www.kaggle.com/datasets/uchitchakma/electron-300m-gguf) (`308.32 MiB`) and place it at:
```
models/electron-ai-300m.gguf
```
(Ignored by Git.)

- **Desktop (Tauri):** `LocalGgufProvider` launches `llama-cli` directly using Electron's native `<|user|>...<|end|><|assistant|>` template and parses compact `<tool>{"name":"read_file","args":{"path":"index.html"}}</tool>` calls.
- **Browser dev mode (`localhost:1420`):** Start `llama-server` on port `8089` — Vite automatically proxies `/api/llama` to it (~157 tok/s on Apple Silicon):
```bash
llama-server -m models/electron-ai-300m.gguf --host 127.0.0.1 --port 8089 -c 2048
```
Or open **Models & Settings** in the app to attach any local `.gguf` path, Ollama, LM Studio, or OpenAI-compatible API provider.

## License

MIT
