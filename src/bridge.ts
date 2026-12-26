import type { AgentMode, Message, ModelProfile } from "./types";
import { buildActiveSkillsPrompt } from "./skills";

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

/**
 * In browser dev mode, route CORS-restricted providers (like OpenCode Zen)
 * through the local Vite dev proxy. In Tauri desktop builds, call directly.
 */
export function resolveApiBaseUrl(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, "");
  if (!isTauriRuntime() && /^https:\/\/opencode\.ai\/zen\/v1$/i.test(clean)) {
    return "/api/opencode";
  }
  return clean;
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
    const endpoint = `${resolveApiBaseUrl(model.base_url)}/chat/completions`;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (model.api_key?.trim()) {
      headers.Authorization = `Bearer ${model.api_key.trim()}`;
    }

    const AGENT_TOOLS = [
      {
        type: "function",
        function: {
          name: "list_dir",
          description: "List files and folders at a path (workspace-relative or ~/Downloads).",
          parameters: {
            type: "object",
            properties: { path: { type: "string", description: "Directory path, e.g. '.' or '~/Downloads'." } },
          },
        },
      },
      {
        type: "function",
        function: {
          name: "read_file",
          description: "Read a UTF-8 text file.",
          parameters: {
            type: "object",
            properties: { path: { type: "string" } },
            required: ["path"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "write_file",
          description: "Create or overwrite a UTF-8 text file.",
          parameters: {
            type: "object",
            properties: {
              path: { type: "string" },
              content: { type: "string" },
            },
            required: ["path", "content"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "edit_file",
          description: "Replace an exact text snippet in a file.",
          parameters: {
            type: "object",
            properties: {
              path: { type: "string" },
              target: { type: "string" },
              replacement: { type: "string" },
            },
            required: ["path", "target", "replacement"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "run_command",
          description: "Execute a shell command on the user's machine (e.g. npm create vite, ls, pytest).",
          parameters: {
            type: "object",
            properties: { command: { type: "string" } },
            required: ["command"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "web_search",
          description: "Search the live internet (DuckDuckGo) and return top titles, URLs, and snippets.",
          parameters: {
            type: "object",
            properties: { query: { type: "string", description: "Search query." } },
            required: ["query"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "fetch_url",
          description: "Fetch a public http/https webpage or JSON endpoint and return readable text.",
          parameters: {
            type: "object",
            properties: { url: { type: "string", description: "Full http:// or https:// URL." } },
            required: ["url"],
          },
        },
      },
    ];

    const isGemini = endpoint.includes("generativelanguage.googleapis.com");
    const rawModelId = model.model_id || model.name;
    const resolvedModelId = isGemini ? rawModelId.replace(/^models\//, "") : rawModelId;
    const includeTools = mode !== "chat";

    const skillsBlock = buildActiveSkillsPrompt(includeTools);
    const apiMessages: Array<Record<string, unknown>> = [
      {
        role: "system",
        content: (includeTools
          ? `You are an agentic coding assistant inside Electron AI Harness. You HAVE real tools (list_dir, read_file, write_file, edit_file, run_command, web_search, fetch_url) connected to the user's local machine (workspace: ${workspacePath}, ~/Downloads is also allowed) and the live internet. Actually use your tools to execute requests instead of only giving instructions! Keep replies concise.`
          : "You are a helpful, concise AI assistant inside Electron AI Harness.") + skillsBlock,
      },
      ...history
        .filter(
          (m) =>
            m.role !== "tool" &&
            !(m.role === "assistant" && m.content.trim().startsWith("Error:"))
        )
        .map((m) => ({ role: m.role, content: m.content })),
    ];

    const toolLogs: string[] = [];

    for (let step = 0; step < 6; step++) {
      const reqController = new AbortController();
      const onOuterAbort = () => reqController.abort();
      signal?.addEventListener("abort", onOuterAbort, { once: true });
      const timeoutId = setTimeout(() => reqController.abort(), 35000);

      let res: Response;
      try {
        const body: Record<string, unknown> = {
          model: resolvedModelId,
          messages: apiMessages,
        };
        if (includeTools) {
          body.tools = AGENT_TOOLS;
          body.tool_choice = "auto";
        }
        res = await fetch(endpoint, {
          method: "POST",
          headers,
          signal: reqController.signal,
          body: JSON.stringify(body),
        });
      } catch (err) {
        if (signal?.aborted) throw err;
        if (reqController.signal.aborted) {
          throw new Error(
            `Request timed out after 35s waiting for ${resolvedModelId}. Try starting a new conversation or switching models.`
          );
        }
        throw err;
      } finally {
        clearTimeout(timeoutId);
        signal?.removeEventListener("abort", onOuterAbort);
      }

      if (!res.ok) {
        throw new Error(`Provider error (${res.status}): ${await res.text()}`);
      }

      const data = await res.json();
      const message = data?.choices?.[0]?.message;
      const toolCalls: Array<{ id?: string; function?: { name?: string; arguments?: string } }> =
        Array.isArray(message?.tool_calls) ? message.tool_calls : [];

      if (toolCalls.length === 0) {
        const finalThought =
          toolLogs.length > 0
            ? toolLogs.join("\n")
            : message?.reasoning_content ?? undefined;
        return {
          id: uid(),
          role: "assistant",
          content: message?.content ?? "",
          thought: finalThought,
          created_at: new Date().toISOString(),
        };
      }

      apiMessages.push({
        role: "assistant",
        content: message?.content ?? "",
        tool_calls: toolCalls,
      });

      for (const tc of toolCalls) {
        const name = tc.function?.name || "";
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(tc.function?.arguments || "{}");
        } catch {
          parsedArgs = {};
        }

        onToken?.(`Running tool \`${name}\`…`);

        const toolRes = await fetch("/api/agent/tool", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal,
          body: JSON.stringify({ name, args: parsedArgs, workspacePath }),
        });
        const toolJson = await toolRes.json();
        const output = String(toolJson?.output ?? "");
        const status = toolJson?.is_error ? "ERR" : "OK";
        toolLogs.push(`[${status}] ${name}(${JSON.stringify(parsedArgs)}) -> ${output.slice(0, 220)}`);

        apiMessages.push({
          role: "tool",
          tool_call_id: tc.id || uid(),
          content: output,
        });
      }
    }

    return {
      id: uid(),
      role: "assistant",
      thought: toolLogs.join("\n"),
      content: "Reached maximum agent steps (6).",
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
          n_predict: 1024,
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
