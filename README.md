# Electron AI Harness

An open-source, cross-platform AI agent harness built from scratch around **Electron AI** (300M local model) — while letting you swap in any local GGUF or OpenAI-compatible model anytime.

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
Place your quantized GGUF model at:
```
models/electron-ai-300m.gguf
```
(Ignored by Git.) Or open **Models & Settings** in the app to attach any local `.gguf` path, `llama-server` URL, Ollama, LM Studio, or API provider.

## License

MIT
