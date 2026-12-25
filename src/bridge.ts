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
  onToken?: (partial: string) => void;
  signal?: AbortSignal;
}): Promise<Message> {
  const { model, workspacePath, history, mode, onToken, signal } = params;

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

  if (model.kind === "local_gguf") {
    const endpoint = model.base_url?.trim()
      ? `${model.base_url.trim().replace(/\/+$/, "")}/completion`
      : "/api/llama/completion";
    const prompt =
      history
        .filter((m) => m.role !== "tool")
        .slice(-8)
        .map((m) =>
          m.role === "assistant"
            ? `<|assistant|>${m.content.trim()}<|end|>`
            : `<|user|>${m.content.trim()}<|end|>`
        )
        .join("") + "<|assistant|>";

    try {
      const useStream = Boolean(onToken);
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          prompt,
          n_predict: 512,
          temperature: 0.65,
          top_k: 40,
          top_p: 0.92,
          repeat_penalty: 1.15,
          repeat_last_n: 64,
          cache_prompt: true,
          stream: useStream,
          stop: ["<|end|>", "<|user|>"],
        }),
      });
      if (!res.ok) {
        throw new Error(`llama-server HTTP ${res.status}`);
      }

      if (useStream && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let fullText = "";
        let tps: string | null = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr || jsonStr === "[DONE]") continue;
            try {
              const chunk = JSON.parse(jsonStr);
              if (typeof chunk?.content === "string") {
                fullText += chunk.content;
                onToken?.(fullText.replace(/<\|end\|>/g, ""));
              }
              if (chunk?.timings?.predicted_per_second != null) {
                tps = `${Number(chunk.timings.predicted_per_second).toFixed(1)} tok/s`;
              }
            } catch {
              // Ignore partial SSE chunk
            }
          }
        }
        const rawContent = fullText.replace(/<\|end\|>/g, "").trim();
        return {
          id: uid(),
          role: "assistant",
          thought: tps ? `Electron AI 300M (Q8_0 GGUF) · ${tps}` : "Electron AI 300M (Q8_0 GGUF)",
          content: rawContent || "(empty response)",
          created_at: new Date().toISOString(),
        };
      }

      const data = await res.json();
      const rawContent = String(data?.content ?? "").replace(/<\|end\|>/g, "").trim();
      const tps =
        data?.timings?.predicted_per_second != null
          ? `${Number(data.timings.predicted_per_second).toFixed(1)} tok/s`
          : null;
      return {
        id: uid(),
        role: "assistant",
        thought: tps ? `Electron AI 300M (Q8_0 GGUF) · ${tps}` : "Electron AI 300M (Q8_0 GGUF)",
        content: rawContent || "(empty response)",
        created_at: new Date().toISOString(),
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return {
          id: uid(),
          role: "assistant",
          thought: "Generation stopped by user.",
          content: "(stopped)",
          created_at: new Date().toISOString(),
        };
      }
      // Fall through to helpful setup message if llama-server isn't running
    }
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
