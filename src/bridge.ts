import type { AgentMode, MediaAttachment, Message, ModelProfile, ToolResult } from "./types";
import { buildActiveSkillsPrompt } from "./skills";
import { BUILTIN_TOOL_SPECS, executeRemoteTool } from "./agent/tools";
import { executeMcpToolCall, getConnectedMcpToolSpecs } from "./agent/mcp";
import { evaluatePermission } from "./agent/permissions";
import { buildVaultSummaryForPrompt } from "./components/CredentialsVaultModal";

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
  if (!isTauriRuntime()) {
    if (/^https:\/\/opencode\.ai\/zen\/v1$/i.test(clean)) return "/api/opencode";
    if (/^https:\/\/api\.anthropic\.com\/v1$/i.test(clean)) return "/api/anthropic";
    if (/^https:\/\/api\.perplexity\.ai$/i.test(clean)) return "/api/perplexity";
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
  projectContext?: string;
  history: Message[];
  mode: AgentMode;
  onToken?: (partial: string) => void;
  onToolStep?: (steps: ToolResult[]) => void;
  onStatus?: (status: string) => void;
  signal?: AbortSignal;
}): Promise<Message> {
  const { model, workspacePath, projectContext, history, mode, onToken, onToolStep, onStatus, signal } = params;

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

    const isGemini = endpoint.includes("generativelanguage.googleapis.com");
    const rawModelId = model.model_id || model.name;
    const resolvedModelId = isGemini ? rawModelId.replace(/^models\//, "") : rawModelId;
    const includeTools = mode !== "chat";

    // Native OpenAI/Gemini/Claude function calling handles tools directly —
    // never inject the legacy local-GGUF `<tool>{...}</tool>` text skill here.
    const skillsBlock = buildActiveSkillsPrompt(false);
    const allTools = includeTools
      ? [...BUILTIN_TOOL_SPECS, ...getConnectedMcpToolSpecs()]
      : [];
    const effectiveWorkspace =
      !workspacePath || workspacePath === "." || workspacePath.toLowerCase() === "public"
        ? "current harness workspace (default)"
        : workspacePath;

    const apiMessages: Array<Record<string, unknown>> = [
      {
        role: "system",
        content: (includeTools
          ? [
              "You are an expert autonomous agent inside Electron AI Harness (OpenCode-grade runtime).",
              `Workspace: ${effectiveWorkspace}. User home folders ~/Downloads, ~/Desktop, and ~/Documents are also allowed when requested.`,
              "You have REAL working tools: filesystem (list_dir, glob, grep, read_file, write_file, edit_file), git (git_status, git_diff), shell & background tasks (run_command, start_background, task_status, kill_task — with ffmpeg, magick/sips, ssh, scp, curl, python3, node, npm available when installed), headless Chrome via Playwright (browser_navigate, browser_snapshot, browser_click, browser_type, browser_screenshot), web (web_search, fetch_url), image generation (generate_image), planning (update_plan), delegation (spawn_subagent), plus any connected MCP plugin tools.",
              "You can handle any real computer task the user asks for — compressing videos/images, building standalone HTML/web apps, connecting to SSH/FTP servers or WordPress REST APIs with user-provided credentials, managing plugins/settings, scraping or testing websites in the browser, and creating/editing full projects — using the shell and built-in tools.",
              "Operating principles:",
              "1. Use tools ONLY when the user asks for an action, file/system/web lookup, or code task. For casual chat, greetings, or unclear/ambiguous typos, reply directly in plain text without calling tools — and ask a brief clarifying question when needed.",
              "2. Inspect before editing: use read_file, grep, or glob before changing code, and prefer surgical edit_file calls.",
              "3. For multi-step tasks, call update_plan first and keep statuses accurate.",
              "4. Always verify changes (build, tests, or browser_screenshot) and recover cleanly if a tool returns an error — try an alternate command or path instead of stopping.",
              "5. Ask for confirmation before deleting user files or running destructive commands.",
              "6. Be concise, accurate, and cite real tool output — never fabricate paths, sizes, or results.",
              "7. When answering with user screenshots or browser_screenshot output, locate the exact UI code and fix it cleanly.",
              "8. Creating Automations: Electron AI Harness has a real built-in Automations scheduler (supporting multiple times per day, multiple days per week, or interval). Whenever the user asks you to create/schedule an automation in the app, output one JSON tag per automation on its own line: <automation_create>{\"name\":\"...\",\"frequency\":\"daily\",\"dailyTimes\":[\"09:00\",\"21:00\"],\"prompt\":\"...\",\"enabled\":true}</automation_create> (for weekly use \"frequency\":\"weekly\",\"weeklyDays\":[1,3,5],\"weeklyTime\":\"HH:MM\" where 0=Sun..6=Sat; for interval use \"frequency\":\"interval\",\"intervalMinutes\":60; optional \"runMode\":\"new_chat\"|\"same_chat\"). The harness automatically creates it in the Automations page and confirms it.",
              "9. Missing Path or Permission Boundary: If the user attaches or mentions a folder/file whose path is incomplete (e.g. \"/my-folder\" without a home/root path) OR a tool returns \"Path escapes allowed directories\" / permission denied, STOP IMMEDIATELY. NEVER fall back to editing or creating files in the current workspace / Electron AI Harness repo. Politely tell the user that this is not a full accessible path, ask them to paste the full path (e.g. \"/Users/.../folder\"), and wait for their reply.",
              "10. Diagrams & Background Processes: You can render flowcharts, sequence diagrams, ER diagrams, and state diagrams directly in chat using fenced ```mermaid code blocks. Use start_background for long-running servers (like dev servers), and check/stop them with task_status / kill_task. The user can view and pause background processes from the collapsible Background dropdown above the composer.",
            ].join("\n")
          : "You are a helpful, concise AI assistant inside Electron AI Harness.")
          + skillsBlock
          + (projectContext?.trim() ? `\n\nProject Context:\n${projectContext.trim()}` : "")
          + (includeTools ? buildVaultSummaryForPrompt(workspacePath) : ""),
      },
      ...history
        .filter(
          (m) =>
            m.role !== "tool" &&
            !(m.role === "assistant" && m.content.trim().startsWith("Error:"))
        )
        .map((m) => {
          const fileContext =
            m.role === "user" && m.files && m.files.length > 0
              ? m.files
                  .map((f) => {
                    if (f.kind === "folder") return `[Attached folder: ${f.name}${f.path ? ` (${f.path})` : ""}]`;
                    if (f.textContent) return `File: ${f.name}${f.path ? ` (${f.path})` : ""}\n\`\`\`\n${f.textContent}\n\`\`\``;
                    return `[Attached ${f.kind}: ${f.name} (${f.sizeLabel})${f.path ? ` — path: ${f.path}` : ""}]`;
                  })
                  .join("\n\n")
              : "";
          const fullText = [m.content, fileContext].filter(Boolean).join("\n\n");
          if (m.role === "user" && m.images && m.images.length > 0) {
            return {
              role: "user",
              content: [
                ...(fullText ? [{ type: "text", text: fullText }] : []),
                ...m.images.map((url) => ({ type: "image_url", image_url: { url } })),
              ],
            };
          }
          return { role: m.role, content: fullText };
        }),
    ];

    const compactApiMessages = () => {
      // Keep system message (index 0) and recent 14 messages verbatim;
      // trim older tool outputs so long sessions stay fast and preserve context.
      const cutoff = Math.max(1, apiMessages.length - 14);
      for (let i = 1; i < cutoff; i++) {
        const msg = apiMessages[i];
        if (msg.role === "tool" && typeof msg.content === "string" && msg.content.length > 2400) {
          msg.content = msg.content.slice(0, 1800) + "\n... [compacted older tool output]";
        }
      }
    };

    const toolSteps: ToolResult[] = [];
    const mediaAttachments: MediaAttachment[] = [];
    let lastToolSig = "";
    let repeatToolCount = 0;

    for (let step = 0; step < 100; step++) {
      compactApiMessages();
      let res: Response | null = null;
      const wantStream = Boolean(onToken);
      const maxAttempts = 3;
      let lastErrText = "";

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        onStatus?.(
          attempt === 0
            ? `Waiting on ${resolvedModelId} (step ${step + 1})…`
            : `Retrying ${resolvedModelId} (attempt ${attempt + 1}/${maxAttempts})…`
        );
        const reqController = new AbortController();
        const onOuterAbort = () => reqController.abort();
        signal?.addEventListener("abort", onOuterAbort, { once: true });
        const timeoutId = setTimeout(() => reqController.abort(), 120000);
        try {
          const body: Record<string, unknown> = {
            model: resolvedModelId,
            messages: apiMessages,
            stream: wantStream,
          };
          if (includeTools && allTools.length > 0) {
            body.tools = allTools;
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
              `Request timed out after 120s waiting for ${resolvedModelId}. Try starting a new conversation or switching models.`
            );
          }
          throw err;
        } finally {
          clearTimeout(timeoutId);
          signal?.removeEventListener("abort", onOuterAbort);
        }

        if (res.ok) break;
        lastErrText = await res.text();
        const transient = [429, 500, 502, 503, 504].includes(res.status);
        if (!transient || attempt === maxAttempts - 1 || signal?.aborted) {
          throw new Error(`Provider error (${res.status}): ${lastErrText}`);
        }
        // Backoff on transient rate-limit / server hiccup
        const waitMs = 800 * (attempt + 1);
        onStatus?.(`HTTP ${res.status} from ${resolvedModelId} — retrying in ${(waitMs / 1000).toFixed(1)}s…`);
        await new Promise((r) => setTimeout(r, waitMs));
      }

      if (!res || !res.ok) {
        throw new Error(`Provider error: ${lastErrText || "No response"}`);
      }

      const contentType = res.headers.get("content-type") || "";
      let messageContent = "";
      let reasoningContent: string | undefined;
      type RawToolCall = {
        id?: string;
        type?: string;
        function?: { name?: string; arguments?: string };
        extra_content?: unknown;
        thought_signature?: unknown;
      };
      let toolCalls: RawToolCall[] = [];

      if (wantStream && contentType.includes("text/event-stream") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        const streamedCalls = new Map<
          number,
          { id: string; name: string; arguments: string; extra_content?: unknown; thought_signature?: unknown }
        >();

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
              const delta = chunk?.choices?.[0]?.delta;
              if (!delta) continue;
              if (typeof delta.content === "string" && delta.content.length > 0) {
                messageContent += delta.content;
                onToken?.(messageContent);
              }
              if (typeof delta.reasoning_content === "string" && delta.reasoning_content.length > 0) {
                reasoningContent = (reasoningContent ?? "") + delta.reasoning_content;
              }
              if (Array.isArray(delta.tool_calls)) {
                for (const tc of delta.tool_calls) {
                  const idx = typeof tc.index === "number" ? tc.index : 0;
                  const entry: {
                    id: string;
                    name: string;
                    arguments: string;
                    extra_content?: unknown;
                    thought_signature?: unknown;
                  } = streamedCalls.get(idx) ?? {
                    id: tc.id || uid(),
                    name: "",
                    arguments: "",
                  };
                  if (tc.id) entry.id = tc.id;
                  if (tc.function?.name) entry.name += tc.function.name;
                  if (tc.function?.arguments) entry.arguments += tc.function.arguments;
                  // Preserve Gemini thought_signature / provider extra_content verbatim!
                  if (tc.extra_content !== undefined) entry.extra_content = tc.extra_content;
                  if (tc.thought_signature !== undefined) entry.thought_signature = tc.thought_signature;
                  streamedCalls.set(idx, entry);
                }
              }
            } catch {
              // ignore partial SSE chunk
            }
          }
        }
        toolCalls = Array.from(streamedCalls.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([, v]) => {
            const out: RawToolCall = {
              id: v.id,
              type: "function",
              function: { name: v.name, arguments: v.arguments },
            };
            if (v.extra_content !== undefined) out.extra_content = v.extra_content;
            if (v.thought_signature !== undefined) out.thought_signature = v.thought_signature;
            return out;
          });
      } else {
        const data = await res.json();
        const message = data?.choices?.[0]?.message;
        messageContent = String(message?.content ?? "");
        reasoningContent = message?.reasoning_content ?? undefined;
        toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
      }

      if (toolCalls.length === 0) {
        return {
          id: uid(),
          role: "assistant",
          content: messageContent,
          media: mediaAttachments.length > 0 ? mediaAttachments : undefined,
          thought: reasoningContent,
          tool_steps: toolSteps.length > 0 ? toolSteps : undefined,
          created_at: new Date().toISOString(),
        };
      }

      apiMessages.push({
        role: "assistant",
        content: messageContent || null,
        tool_calls: toolCalls,
      });

      // Loop guard: stop if the model repeats the exact same tool call(s) 3 rounds in a row
      const sig = JSON.stringify(
        toolCalls.map((tc) => [tc.function?.name, tc.function?.arguments])
      );
      if (sig === lastToolSig) {
        repeatToolCount += 1;
      } else {
        lastToolSig = sig;
        repeatToolCount = 1;
      }
      if (repeatToolCount >= 3) {
        return {
          id: uid(),
          role: "assistant",
          media: mediaAttachments.length > 0 ? mediaAttachments : undefined,
          tool_steps: toolSteps.length > 0 ? toolSteps : undefined,
          content: "Paused to prevent a loop (repeated the same tool call 3 times). [[CONTINUE_TURN]]",
          created_at: new Date().toISOString(),
        };
      }

      for (const tc of toolCalls) {
        const callId = tc.id || uid();
        const name = tc.function?.name || "";
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(tc.function?.arguments || "{}");
        } catch {
          parsedArgs = {};
        }

        const decision = evaluatePermission(name, parsedArgs, mode);
        let result: ToolResult;

        if (decision.effect === "deny" || decision.effect === "ask") {
          result = {
            tool_call_id: callId,
            name,
            args: parsedArgs,
            output: `Permission ${decision.effect}: ${decision.reason}`,
            is_error: true,
            duration_ms: 0,
            summary: decision.effect,
          };
        } else if (name === "update_plan") {
          const steps = Array.isArray(parsedArgs.steps) ? parsedArgs.steps : [];
          const formatted = steps
            .map((s: any) => {
              const mark = s?.status === "done" ? "[x]" : s?.status === "in_progress" ? "[~]" : "[ ]";
              return `${mark} ${String(s?.title ?? "")}`;
            })
            .join("\n");
          const doneCount = steps.filter((s: any) => s?.status === "done").length;
          result = {
            tool_call_id: callId,
            name,
            args: parsedArgs,
            output: formatted || "(empty plan)",
            is_error: false,
            duration_ms: 0,
            summary: `${doneCount}/${steps.length} done`,
          };
        } else if (name === "spawn_subagent") {
          const started = performance.now();
          const task = String(parsedArgs.task ?? "").trim();
          const role = String(parsedArgs.role ?? "Subagent").trim();
          onToken?.(`Spawning subagent \`${role}\`…`);
          try {
            const subMsg = await sendTurn({
              model,
              workspacePath,
              mode: "agent",
              signal,
              history: [
                {
                  id: uid(),
                  role: "user",
                  content: `[Subagent role: ${role}] ${task}\nUse read/search tools as needed and return a concise factual summary.`,
                  created_at: new Date().toISOString(),
                },
              ],
            });
            result = {
              tool_call_id: callId,
              name,
              args: parsedArgs,
              output: subMsg.content || "(subagent returned empty output)",
              is_error: false,
              duration_ms: Math.round(performance.now() - started),
              summary: role,
            };
          } catch (subErr) {
            result = {
              tool_call_id: callId,
              name,
              args: parsedArgs,
              output: subErr instanceof Error ? subErr.message : String(subErr),
              is_error: true,
              duration_ms: Math.round(performance.now() - started),
              summary: "failed",
            };
          }
        } else if (name === "generate_image") {
          const started = performance.now();
          const prompt = String(parsedArgs.prompt ?? "").trim();
          const size = String(parsedArgs.size ?? "1024x1024").trim();
          onStatus?.(`Generating image…`);
          onToken?.(`Generating image…`);
          try {
            const r = await fetch("/api/media/image", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal,
              body: JSON.stringify({
                baseUrl: model.base_url.trim().replace(/\/+$/, ""),
                apiKey: model.api_key ?? "",
                model: resolvedModelId,
                prompt,
                size,
              }),
            });
            const data = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
            if (r.ok && data?.ok && data?.url) {
              mediaAttachments.push({
                kind: "image",
                url: String(data.url),
                prompt,
                filename: `electron-image-${Date.now()}.png`,
              });
              result = {
                tool_call_id: callId,
                name,
                args: parsedArgs,
                output: `Image generated successfully with ${data.model}. Displayed inline with download button.`,
                is_error: false,
                duration_ms: Math.round(performance.now() - started),
                summary: `${data.model} · ${size}`,
              };
            } else {
              result = {
                tool_call_id: callId,
                name,
                args: parsedArgs,
                output: `Image generation failed: ${data?.error ?? `HTTP ${r.status}`}. Connect an image-capable provider (OpenAI, Gemini) or an MCP plugin like Higgsfield AI.`,
                is_error: true,
                duration_ms: Math.round(performance.now() - started),
                summary: "failed",
              };
            }
          } catch (imgErr) {
            result = {
              tool_call_id: callId,
              name,
              args: parsedArgs,
              output: imgErr instanceof Error ? imgErr.message : String(imgErr),
              is_error: true,
              duration_ms: Math.round(performance.now() - started),
              summary: "failed",
            };
          }
        } else if (name.startsWith("mcp__")) {
          onStatus?.(`Calling MCP tool ${name}…`);
          onToken?.(`Calling MCP tool \`${name}\`…`);
          result = await executeMcpToolCall(callId, name, parsedArgs, signal);
        } else {
          onStatus?.(`Running ${name}…`);
          onToken?.(`Running tool \`${name}\`…`);
          result = await executeRemoteTool({
            id: callId,
            name,
            args: parsedArgs,
            workspacePath,
            signal,
          });
        }

        toolSteps.push(result);
        onToolStep?.([...toolSteps]);
        apiMessages.push({
          role: "tool",
          tool_call_id: callId,
          content: result.output,
        });
        // If Playwright captured a screenshot, inject it as a multimodal image
        // so vision-capable models (Gemini, GPT-4o, Claude) can visually inspect it.
        if (result.screenshot) {
          apiMessages.push({
            role: "user",
            content: [
              { type: "text", text: `Live browser screenshot from ${name}:` },
              { type: "image_url", image_url: { url: result.screenshot } },
            ],
          });
        }
      }
    }

    return {
      id: uid(),
      role: "assistant",
      media: mediaAttachments.length > 0 ? mediaAttachments : undefined,
      tool_steps: toolSteps.length > 0 ? toolSteps : undefined,
      content: "Paused after 100 agent steps to protect your tokens. [[CONTINUE_TURN]]",
      created_at: new Date().toISOString(),
    };
  }

  if (model.kind === "local_gguf") {
    const endpoint = model.base_url?.trim()
      ? `${model.base_url.trim().replace(/\/+$/, "")}/completion`
      : "/api/llama/completion";
    const includeTools = mode !== "chat";

    const parseToolCalls = (text: string): Array<{ name: string; args: Record<string, unknown> }> => {
      const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
      const re = /<tool>\s*(\{[\s\S]*?\})\s*<\/tool>/gi;
      let match: RegExpExecArray | null;
      while ((match = re.exec(text)) !== null) {
        try {
          const parsed = JSON.parse(match[1]);
          if (parsed && typeof parsed.name === "string" && parsed.name.trim()) {
            calls.push({
              name: parsed.name.trim(),
              args: parsed.args && typeof parsed.args === "object" ? parsed.args : {},
            });
          }
        } catch {
          // Ignore malformed tool JSON
        }
      }
      return calls;
    };

    const callLocalLlama = async (
      prompt: string,
      streamToUi: boolean
    ): Promise<{ content: string; tps: string | null }> => {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          prompt,
          // 1536 (was 1024): allow 800-1500-token long-form answers, matching
          // LOCAL_MAX_NEW_TOKENS in crates/harness-core/src/provider.rs.
          n_predict: 1536,
          temperature: 0.2,
          top_k: 40,
          top_p: 0.9,
          repeat_penalty: 1.1,
          repeat_last_n: 64,
          cache_prompt: true,
          stream: streamToUi,
          stop: ["<|end|>", "<|user|>"],
        }),
      });
      if (!res.ok) {
        throw new Error(`llama-server HTTP ${res.status}`);
      }

      if (streamToUi && res.body) {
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
                const visible = fullText.replace(/<\|end\|>/g, "");
                if (!includeTools || !visible.trimStart().startsWith("<tool>")) {
                  onToken?.(visible);
                }
              }
              if (chunk?.timings?.predicted_per_second != null) {
                tps = `${Number(chunk.timings.predicted_per_second).toFixed(1)} tok/s`;
              }
            } catch {
              // Ignore partial SSE chunk
            }
          }
        }
        return { content: fullText.replace(/<\|end\|>/g, "").trim(), tps };
      }

      const data = await res.json();
      const rawContent = String(data?.content ?? "").replace(/<\|end\|>/g, "").trim();
      const tps =
        data?.timings?.predicted_per_second != null
          ? `${Number(data.timings.predicted_per_second).toFixed(1)} tok/s`
          : null;
      return { content: rawContent, tps };
    };

    const convoTurns: Array<{ role: "user" | "assistant"; content: string }> = history
      .filter((m) => m.role !== "tool")
      .slice(-8)
      .map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content.trim(),
      }));

    const buildPrompt = () =>
      convoTurns
        .map((m) =>
          m.role === "assistant"
            ? `<|assistant|>${m.content}<|end|>`
            : `<|user|>${m.content}<|end|>`
        )
        .join("") + "<|assistant|>";

    const toolSteps: ToolResult[] = [];
    const executedKeys = new Set<string>();
    let lastTps: string | null = null;
    let lastToolOutput = "";

    try {
      const maxSteps = includeTools ? 6 : 1;
      for (let step = 0; step < maxSteps; step++) {
        const useStream = Boolean(onToken);
        const { content: rawContent, tps } = await callLocalLlama(buildPrompt(), useStream);
        if (tps) lastTps = tps;

        const toolCalls = includeTools ? parseToolCalls(rawContent) : [];
        if (toolCalls.length === 0) {
          return {
            id: uid(),
            role: "assistant",
            thought: lastTps ? `Electron AI 300M (Q8_0 GGUF) · ${lastTps}` : "Electron AI 300M (Q8_0 GGUF)",
            tool_steps: toolSteps.length > 0 ? toolSteps : undefined,
            content: rawContent || lastToolOutput || "(empty response)",
            created_at: new Date().toISOString(),
          };
        }

        let ranAnyNew = false;
        const resultBlocks: string[] = [];
        for (const tc of toolCalls) {
          const key = `${tc.name}:${JSON.stringify(tc.args)}`;
          if (executedKeys.has(key)) continue;
          executedKeys.add(key);
          ranAnyNew = true;

          const callId = uid();
          const decision = evaluatePermission(tc.name, tc.args, mode);
          let result: ToolResult;

          if (decision.effect === "deny" || decision.effect === "ask") {
            result = {
              tool_call_id: callId,
              name: tc.name,
              args: tc.args,
              output: `Permission ${decision.effect}: ${decision.reason}`,
              is_error: true,
              duration_ms: 0,
              summary: decision.effect,
            };
          } else {
            onToken?.(`Running tool \`${tc.name}\`…`);
            result = await executeRemoteTool({
              id: callId,
              name: tc.name,
              args: tc.args,
              workspacePath,
              signal,
            });
          }

          toolSteps.push(result);
          lastToolOutput = result.output;
          const status = result.is_error ? "ERR" : "OK";
          resultBlocks.push(`Tool \`${tc.name}\` (${status}):\n\`\`\`\n${result.output.slice(0, 4000)}\n\`\`\``);
        }

        if (!ranAnyNew) {
          return {
            id: uid(),
            role: "assistant",
            thought: lastTps ? `Electron AI 300M (Q8_0 GGUF) · ${lastTps}` : "Electron AI 300M (Q8_0 GGUF)",
            tool_steps: toolSteps.length > 0 ? toolSteps : undefined,
            content: lastToolOutput || "(tool already executed)",
            created_at: new Date().toISOString(),
          };
        }

        convoTurns.push({ role: "assistant", content: rawContent });
        convoTurns.push({
          role: "user",
          content:
            `${resultBlocks.join("\n\n")}\n` +
            `Now answer the user directly using this tool output. Do not repeat the same tool call.`,
        });
      }

      return {
        id: uid(),
        role: "assistant",
        thought: lastTps ? `Electron AI 300M (Q8_0 GGUF) · ${lastTps}` : "Electron AI 300M (Q8_0 GGUF)",
        tool_steps: toolSteps.length > 0 ? toolSteps : undefined,
        content: lastToolOutput || "Reached maximum agent steps (6).",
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
