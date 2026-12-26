import type { AgentMode, PermissionEffect, PermissionRule } from "../types";

const READ_TOOLS = new Set(["list_dir", "glob", "grep", "read_file", "git_status", "git_diff", "task_status", "browser_navigate", "browser_snapshot", "browser_screenshot", "web_search", "fetch_url"]);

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
  customRules: PermissionRule[] = []
): PermissionDecision {
  if (mode === "chat") {
    return { effect: "deny", reason: "Tools are disabled in Chat mode." };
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
