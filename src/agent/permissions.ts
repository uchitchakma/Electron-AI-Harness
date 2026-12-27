import type { AgentMode, PermissionEffect, PermissionRule, ToolPermissions } from "../types";

const FILE_READ_TOOLS = new Set(["list_dir", "glob", "grep", "read_file", "git_status", "git_diff"]);
const FILE_WRITE_TOOLS = new Set(["write_file", "edit_file"]);
const TERMINAL_TOOLS = new Set(["run_command", "start_background", "task_status", "kill_task"]);
const WEB_TOOLS = new Set(["web_search", "fetch_url"]);
const BROWSER_TOOLS = new Set(["browser_navigate", "browser_snapshot", "browser_click", "browser_type", "browser_screenshot"]);
const READ_TOOLS = new Set(["list_dir", "glob", "grep", "read_file", "git_status", "git_diff", "task_status", "browser_navigate", "browser_snapshot", "browser_screenshot", "web_search", "fetch_url"]);

const STORAGE_SETTINGS = "eai_harness_settings_v2";

function loadToolPermissions(): ToolPermissions {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_SETTINGS) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.toolPermissions) return parsed.toolPermissions as ToolPermissions;
    }
  } catch {
    // ignore storage errors
  }
  return { fileRead: true, fileWrite: true, terminal: true, web: true, browser: true, subagents: true };
}

const DANGEROUS_COMMAND_PATTERNS = [
  /\brm\s+-[a-z]*r[a-z]*f?\s+(\/|~|\$HOME)/i,
  /\bsudo\s+/i,
  /\bgit\s+push\s+(--force|-f)\b/i,
  /\bgit\s+reset\s+--hard\b/i,
  /\bmkfs\b/i,
  /\bdd\s+if=/i,
  />\s*\/dev\/sd[a-z]/i,
];

function wildcardMatch(pattern: string, value: string): boolean {
  if (pattern === "*") return true;
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`, "i").test(value);
}

export function extractResource(name: string, args: Record<string, unknown>): string {
  if (typeof args.path === "string" && args.path.trim()) return args.path.trim();
  if (typeof args.command === "string" && args.command.trim()) return args.command.trim();
  if (typeof args.query === "string" && args.query.trim()) return args.query.trim();
  if (typeof args.pattern === "string" && args.pattern.trim()) return args.pattern.trim();
  if (typeof args.url === "string" && args.url.trim()) return args.url.trim();
  if (typeof args.task === "string" && args.task.trim()) return args.task.trim();
  return name;
}

export interface PermissionDecision {
  effect: PermissionEffect;
  reason: string;
}

/**
 * OpenCode-style sequential permission evaluator.
 * Evaluates custom rules first (first match wins), then falls back to safety
 * guardrails and the active agent mode (`chat` | `agent` | `turbo`).
 */
export function evaluatePermission(
  name: string,
  args: Record<string, unknown>,
  mode: AgentMode,
  customRules: PermissionRule[] = [],
  toolPermissions?: ToolPermissions
): PermissionDecision {
  if (mode === "chat") {
    return { effect: "deny", reason: "Tools are disabled in Chat mode." };
  }

  const perms = toolPermissions ?? loadToolPermissions();
  if (FILE_READ_TOOLS.has(name) && perms.fileRead === false) {
    return { effect: "deny", reason: "File Reading & Search is disabled in Settings → Permissions." };
  }
  if (FILE_WRITE_TOOLS.has(name) && perms.fileWrite === false) {
    return { effect: "deny", reason: "File Writing & Editing is disabled in Settings → Permissions." };
  }
  if (TERMINAL_TOOLS.has(name) && perms.terminal === false) {
    return { effect: "deny", reason: "Terminal & Shell Commands are disabled in Settings → Permissions." };
  }
  if (WEB_TOOLS.has(name) && perms.web === false) {
    return { effect: "deny", reason: "Web & Internet Access is disabled in Settings → Permissions." };
  }
  if (BROWSER_TOOLS.has(name) && perms.browser === false) {
    return { effect: "deny", reason: "Browser Automation (Playwright) is disabled in Settings → Permissions." };
  }
  if (name === "spawn_subagent" && perms.subagents === false) {
    return { effect: "deny", reason: "Subagent Delegation is disabled in Settings → Permissions." };
  }

  const resource = extractResource(name, args);

  // Explicit user rules (first match wins, mirroring OpenCode's rule table)
  for (const rule of customRules) {
    if (wildcardMatch(rule.action, name) && wildcardMatch(rule.resource, resource)) {
      return {
        effect: rule.effect,
        reason: `Matched rule (${rule.action} on ${rule.resource} -> ${rule.effect})`,
      };
    }
  }

  // Always flag destructive shell patterns even outside strict mode
  if (name === "run_command" && typeof args.command === "string") {
    for (const rx of DANGEROUS_COMMAND_PATTERNS) {
      if (rx.test(args.command)) {
        return {
          effect: mode === "turbo" ? "ask" : "deny",
          reason: `Blocked potentially destructive command: ${args.command.slice(0, 80)}`,
        };
      }
    }
  }

  if (mode === "turbo") {
    return { effect: "allow", reason: "Turbo mode allows tool execution." };
  }

  // Balanced `agent` mode: auto-allow reads/search, allow workspace writes/commands
  if (READ_TOOLS.has(name)) {
    return { effect: "allow", reason: "Read/search tool auto-allowed in Agent mode." };
  }
  return { effect: "allow", reason: "Allowed in Agent mode." };
}
