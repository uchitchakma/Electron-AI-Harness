import type { ToolResult } from "../types";

export interface McpToolSchema {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpServerConfig {
  id: string;
  name: string;
  url: string;
  token?: string;
  tools: McpToolSchema[];
  connectedAt: string;
  serverInfo?: string;
}

const STORAGE_MCP = "eai_harness_mcp_configs_v1";

export function loadMcpConfigs(): McpServerConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_MCP);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as McpServerConfig[]) : [];
  } catch {
    return [];
  }
}

export function saveMcpConfigs(configs: McpServerConfig[]): void {
  try {
    localStorage.setItem(STORAGE_MCP, JSON.stringify(configs));
  } catch {
    // ignore storage errors
  }
}

export function getMcpConfig(id: string): McpServerConfig | undefined {
  return loadMcpConfigs().find((c) => c.id === id);
}

export function upsertMcpConfig(config: McpServerConfig): McpServerConfig[] {
  const existing = loadMcpConfigs().filter((c) => c.id !== config.id);
  const next = [...existing, config];
  saveMcpConfigs(next);
  return next;
}

export function removeMcpConfig(id: string): McpServerConfig[] {
  const next = loadMcpConfigs().filter((c) => c.id !== id);
  saveMcpConfigs(next);
  return next;
}

async function rpcCall(
  url: string,
  token: string | undefined,
  method: string,
  params?: Record<string, unknown>,
  signal?: AbortSignal
): Promise<{ ok: boolean; result?: any; error?: string }> {
  const res = await fetch("/api/mcp/call", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      url: url.trim(),
      token: token?.trim() || undefined,
      method,
      params: params ?? {},
    }),
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || !data?.ok) {
    return { ok: false, error: String(data?.error || `HTTP ${res.status}`) };
  }
  return { ok: true, result: data.result };
}

/**
 * Performs a real MCP handshake (initialize + tools/list) against a remote
 * Streamable HTTP / JSON-RPC 2.0 MCP endpoint.
 */
export async function connectMcpServer(
  id: string,
  name: string,
  url: string,
  token?: string
): Promise<{ ok: true; config: McpServerConfig } | { ok: false; error: string }> {
  const cleanUrl = url.trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    return { ok: false, error: "Enter a valid http:// or https:// MCP server URL." };
  }

  const initRes = await rpcCall(cleanUrl, token, "initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "electron-ai-harness", version: "0.1.0" },
  });
  if (!initRes.ok) {
    return { ok: false, error: initRes.error ?? "Failed to initialize MCP server." };
  }

  const serverInfo = initRes.result?.serverInfo
    ? `${initRes.result.serverInfo.name ?? ""} ${initRes.result.serverInfo.version ?? ""}`.trim()
    : undefined;

  const listRes = await rpcCall(cleanUrl, token, "tools/list", {});
  if (!listRes.ok) {
    return { ok: false, error: listRes.error ?? "Connected, but tools/list failed." };
  }

  const rawTools = Array.isArray(listRes.result?.tools) ? listRes.result.tools : [];
  const tools: McpToolSchema[] = rawTools
    .filter((t: any) => t && typeof t.name === "string")
    .map((t: any) => ({
      name: String(t.name),
      description: typeof t.description === "string" ? t.description : undefined,
      inputSchema:
        t.inputSchema && typeof t.inputSchema === "object" ? t.inputSchema : undefined,
    }));

  const config: McpServerConfig = {
    id,
    name,
    url: cleanUrl,
    token: token?.trim() || undefined,
    tools,
    connectedAt: new Date().toISOString(),
    serverInfo,
  };
  upsertMcpConfig(config);
  return { ok: true, config };
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_]/g, "_");
}

/**
 * Exposes all discovered tools from connected MCP servers as OpenAI-compatible
 * function calling schemas: mcp__<serverId>__<toolName>.
 */
export function getConnectedMcpToolSpecs(): Array<{
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}> {
  const configs = loadMcpConfigs();
  const specs: Array<{
    type: "function";
    function: { name: string; description: string; parameters: Record<string, unknown> };
  }> = [];

  for (const cfg of configs) {
    const safeId = sanitizeId(cfg.id);
    for (const tool of cfg.tools) {
      const safeTool = sanitizeId(tool.name);
      specs.push({
        type: "function",
        function: {
          name: `mcp__${safeId}__${safeTool}`.slice(0, 64),
          description: `[MCP: ${cfg.name}] ${tool.description || tool.name}`,
          parameters:
            tool.inputSchema && typeof tool.inputSchema === "object"
              ? tool.inputSchema
              : { type: "object", properties: {} },
        },
      });
    }
  }
  return specs;
}

export async function executeMcpToolCall(
  callId: string,
  fullName: string,
  args: Record<string, unknown>,
  signal?: AbortSignal
): Promise<ToolResult> {
  const started = performance.now();
  const configs = loadMcpConfigs();

  for (const cfg of configs) {
    const prefix = `mcp__${sanitizeId(cfg.id)}__`;
    if (!fullName.startsWith(prefix)) continue;
    const targetSafe = fullName.slice(prefix.length);
    const tool = cfg.tools.find(
      (t) => `${sanitizeId(cfg.id)}__${sanitizeId(t.name)}`.slice(0, 64) === `${sanitizeId(cfg.id)}__${targetSafe}`
    );
    if (!tool) continue;

    const res = await rpcCall(
      cfg.url,
      cfg.token,
      "tools/call",
      { name: tool.name, arguments: args },
      signal
    );

    if (!res.ok) {
      return {
        tool_call_id: callId,
        name: fullName,
        args,
        output: `MCP error (${cfg.name}/${tool.name}): ${res.error}`,
        is_error: true,
        duration_ms: Math.round(performance.now() - started),
        summary: `${cfg.name} error`,
      };
    }

    const contentArr = Array.isArray(res.result?.content) ? res.result.content : [];
    const text =
      contentArr.length > 0
        ? contentArr
            .map((c: any) =>
              typeof c?.text === "string" ? c.text : JSON.stringify(c)
            )
            .join("\n")
        : JSON.stringify(res.result ?? {}, null, 2);

    return {
      tool_call_id: callId,
      name: fullName,
      args,
      output: text,
      is_error: Boolean(res.result?.isError),
      duration_ms: Math.round(performance.now() - started),
      summary: `${cfg.name} · ${tool.name}`,
    };
  }

  return {
    tool_call_id: callId,
    name: fullName,
    args,
    output: `No connected MCP server found for tool "${fullName}".`,
    is_error: true,
    duration_ms: Math.round(performance.now() - started),
    summary: "not connected",
  };
}
