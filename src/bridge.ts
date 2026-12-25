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

export function relativeTime(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d`;
  return `${Math.floor(days / 30)}mo`;
}

export async function sendTurn(params: {
  model: ModelProfile;
  workspacePath: string;
  history: Message[];
  mode: AgentMode;
}): Promise<Message> {
  const { model, workspacePath, history, mode } = params;

  if (isTauriRuntime() && window.__TAURI_INTERNALS__) {
    const updated = await window.__TAURI_INTERNALS__.invoke<Message[]>("run_agent_turn", {
      model,
      workspacePath,
      history,
    });
    const last = updated[updated.length - 1];
    if (last && last.role === "assistant") return last;
  }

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

  const target = model.model_path || "models/electron-ai-300m.gguf";
  return {
    id: uid(),
    role: "assistant",
    thought: `Checked local runtime for ${model.name} (${mode} mode) in ${isTauriRuntime() ? "desktop" : "browser"} mode.`,
    content: [
      `**${model.name}** is selected, and no local weights or \`llama-server\` endpoint are connected yet.`,
      "",
      `- Place your quantized GGUF model at \`${target}\` (or connect a running \`llama-server\` URL in **Settings → Models**).`,
      "- Or switch models anytime from the composer dropdown to test with Ollama, LM Studio, or any OpenAI-compatible API.",
    ].join("\n"),
    created_at: new Date().toISOString(),
  };
}
