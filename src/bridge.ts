import type { AgentMode, Message, ModelProfile } from "./types";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: {
      invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__?.invoke);
}

export function uid(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function sendTurn(params: {
  model: ModelProfile;
  workspacePath: string;
  history: Message[];
  mode: AgentMode;
}): Promise<Message> {
  const { model, workspacePath, history, mode } = params;

  // Desktop mode: execute through the Rust harness-core engine via Tauri 2
  if (isTauriRuntime() && window.__TAURI_INTERNALS__) {
    const updated = await window.__TAURI_INTERNALS__.invoke<Message[]>("run_agent_turn", {
      model,
      workspacePath,
      history,
    });
    const last = updated[updated.length - 1];
    if (last && last.role === "assistant") return last;
  }

  // Browser / connected OpenAI-compatible mode
  if (model.kind === "open_ai_compat" && model.base_url?.trim()) {
    const endpoint = `${model.base_url.trim().replace(/\/+$/, "")}/chat/completions`;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (model.api_key?.trim()) {
      headers.Authorization = `Bearer ${model.api_key.trim()}`;
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: model.model_id || model.name,
        messages: history
          .filter((m) => m.role !== "tool")
          .map((m) => ({ role: m.role, content: m.content })),
      }),
    });

    if (!res.ok) {
      throw new Error(`Provider error (${res.status}): ${await res.text()}`);
    }

    const data = await res.json();
    const message = data?.choices?.[0]?.message;
    return {
      id: uid(),
      role: "assistant",
      content: message?.content ?? "",
      thought: message?.reasoning_content ?? undefined,
      created_at: new Date().toISOString(),
    };
  }

  // Preview mode fallback when bundled Electron AI GGUF weights aren't attached yet
  const target = model.model_path || "models/electron-ai-300m.gguf";
  return {
    id: uid(),
    role: "assistant",
    thought: `Checked local runtime for ${model.name} (${mode} mode) in ${isTauriRuntime() ? "desktop" : "browser preview"} environment.`,
    content: [
      `**${model.name}** is selected, and no local weights or \`llama-server\` endpoint are connected yet.`,
      "",
      `- To run **${model.name}** locally, place your quantized GGUF at \`${target}\` (or point this model to a running \`llama-server\` URL in **Models**).`,
      "- To test right now with another model, open **Models** in the bottom-left and add Ollama, LM Studio, or any OpenAI-compatible API.",
    ].join("\n"),
    created_at: new Date().toISOString(),
  };
}
