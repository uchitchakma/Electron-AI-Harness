export type ProviderKind = "local_gguf" | "open_ai_compat";

export interface ModelProfile {
  id: string;
  name: string;
  subtitle: string;
  kind: ProviderKind;
  model_path?: string;
  base_url?: string;
  model_id?: string;
  api_key?: string;
  bundled: boolean;
  context_length: number;
  enabled?: boolean;
}

export type Role = "system" | "user" | "assistant" | "tool";

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolResult {
  tool_call_id: string;
  name: string;
  args?: Record<string, unknown>;
  output: string;
  is_error: boolean;
  duration_ms?: number;
  summary?: string;
  diff?: string;
  screenshot?: string;
}

export type PermissionEffect = "allow" | "ask" | "deny";

export interface PermissionRule {
  action: string; // e.g. "run_command", "edit_file", "web_*", "*"
  resource: string; // e.g. "*", "src/*", "rm -rf*"
  effect: PermissionEffect;
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  images?: string[]; // data URLs (screenshots pasted/attached by user)
  thought?: string;
  tool_calls?: ToolCall[];
  tool_result?: ToolResult;
  tool_steps?: ToolResult[];
  created_at: string;
}

export interface Conversation {
  id: string;
  title: string;
  project: string;
  projectPath?: string;
  messages: Message[];
  updated_at: string;
  pinned?: boolean;
  archived?: boolean;
  deleted?: boolean;
  unread?: boolean;
}

export type AgentMode = "turbo" | "agent" | "chat";
export type MainView = "chat" | "automations" | "plugins" | "team";
export type ThemeMode = "system" | "light" | "dark";
export type InterfaceLayout = "knowledge" | "engineering";

export interface ThemePreset {
  id: string;
  name: string;
  mode: "light" | "dark";
  bg: string;
  sidebar: string;
  card: string;
  border: string;
  fg: string;
  fgStrong: string;
  fgMuted: string;
  fgSubtle: string;
  accent: string;
  accentFg: string;
}

export interface ToolPermissions {
  fileRead: boolean;
  fileWrite: boolean;
  terminal: boolean;
  web: boolean;
  browser: boolean;
  subagents: boolean;
}

export const DEFAULT_TOOL_PERMISSIONS: ToolPermissions = {
  fileRead: true,
  fileWrite: true,
  terminal: true,
  web: true,
  browser: true,
  subagents: true,
};

export interface AppSettings {
  layout: InterfaceLayout;
  queueMode: "queue" | "immediate";
  sendKey: "enter" | "cmd_enter";
  preventSleep: boolean;
  keepInMenuBar: boolean;
  autoUpdate: boolean;
  conversationSteps: "default" | "verbose";
  themeMode: ThemeMode;
  contrast: "default" | "strong";
  fontFamily: string;
  fontSize: number;
  presetId: string;
  customBg: string;
  customFg: string;
  customAccent: string;
  geminiApiKey: string;
  permissionLevel: "ask" | "balanced" | "turbo";
  toolPermissions?: ToolPermissions;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "everforest",
    name: "Everforest",
    mode: "light",
    bg: "#F8F0DC",
    sidebar: "#E5DDC8",
    card: "#FCF8EC",
    border: "#D9D0B8",
    fg: "#5C6A72",
    fgStrong: "#374349",
    fgMuted: "#6F7C78",
    fgSubtle: "#8B948B",
    accent: "#4E7525",
    accentFg: "#FDFBF4",
  },
  {
    id: "paper",
    name: "Warm Paper",
    mode: "light",
    bg: "#FAF8F4",
    sidebar: "#EFECE6",
    card: "#FFFFFF",
    border: "#E2DDD2",
    fg: "#44413C",
    fgStrong: "#1F1E1B",
    fgMuted: "#6E6A63",
    fgSubtle: "#8D887F",
    accent: "#2563EB",
    accentFg: "#FFFFFF",
  },
  {
    id: "everforest-dark",
    name: "Everforest Dark",
    mode: "dark",
    bg: "#232A2E",
    sidebar: "#1D2326",
    card: "#2B3339",
    border: "#3A454A",
    fg: "#D3C6AA",
    fgStrong: "#EFE6CE",
    fgMuted: "#9DA9A0",
    fgSubtle: "#7A8478",
    accent: "#A7C080",
    accentFg: "#1E2326",
  },
  {
    id: "graphite",
    name: "Graphite Dark",
    mode: "dark",
    bg: "#111317",
    sidebar: "#16191F",
    card: "#1B1F26",
    border: "#2A303B",
    fg: "#C9D1DC",
    fgStrong: "#F0F4F8",
    fgMuted: "#93A0B2",
    fgSubtle: "#6B7788",
    accent: "#60A5FA",
    accentFg: "#0F1216",
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  layout: "engineering",
  queueMode: "queue",
  sendKey: "enter",
  preventSleep: false,
  keepInMenuBar: true,
  autoUpdate: true,
  conversationSteps: "default",
  themeMode: "light",
  contrast: "strong",
  fontFamily: "Inter",
  fontSize: 14,
  presetId: "everforest",
  customBg: "",
  customFg: "",
  customAccent: "",
  geminiApiKey: "",
  permissionLevel: "turbo",
  toolPermissions: DEFAULT_TOOL_PERMISSIONS,
};

export const BUNDLED_MODEL: ModelProfile = {
  id: "electron-ai-300m",
  name: "Electron-300M",
  subtitle: "304M · 3.23B base · SFT v8 · Q8_0 (308 MB)",
  kind: "local_gguf",
  model_path: "models/electron-ai-300m.gguf",
  model_id: "electron-ai-300m",
  bundled: true,
  context_length: 8192,
};

export const MODEL_PRESETS: Array<Omit<ModelProfile, "id">> = [
  {
    name: "Ollama (Local)",
    subtitle: "OpenAI-compat · localhost:11434",
    kind: "open_ai_compat",
    base_url: "http://localhost:11434/v1",
    model_id: "qwen2.5-coder:7b",
    bundled: false,
    context_length: 32768,
  },
  {
    name: "LM Studio (Local)",
    subtitle: "OpenAI-compat · localhost:1234",
    kind: "open_ai_compat",
    base_url: "http://localhost:1234/v1",
    model_id: "local-model",
    bundled: false,
    context_length: 32768,
  },
  {
    name: "Custom Local GGUF",
    subtitle: "Local weights · llama.cpp",
    kind: "local_gguf",
    model_path: "models/custom.gguf",
    model_id: "custom-gguf",
    bundled: false,
    context_length: 8192,
  },
];

export interface PluginEntry {
  id: string;
  name: string;
  description: string;
  category: string;
  badge?: string;
}

export const PLUGIN_CATALOG: PluginEntry[] = [
  {
    id: "llama-cpp-runtime",
    name: "llama.cpp Runtime",
    description: "Run Electron AI 300M and any quantized GGUF model locally with Metal/Vulkan/CPU.",
    category: "Core Runtime",
    badge: "Featured",
  },
  {
    id: "workspace-fs",
    name: "Workspace Files",
    description: "Sandboxed file reading, editing, directory listing, and diff review inside your repo.",
    category: "Core Runtime",
  },
  {
    id: "shell-runner",
    name: "Shell Commands",
    description: "Execute builds, tests, and git commands with configurable approval rules.",
    category: "Core Runtime",
  },
  {
    id: "mcp-bridge",
    name: "MCP Client",
    description: "Connect any Model Context Protocol server to extend tools and data sources.",
    category: "Integrations",
  },
  {
    id: "github-connector",
    name: "GitHub",
    description: "Inspect pull requests, issues, diffs, and branch status directly in chat.",
    category: "Integrations",
  },
  {
    id: "browser-preview",
    name: "Browser Preview",
    description: "Preview local web apps and inspect visual state during UI development.",
    category: "Build & Test",
  },
  {
    id: "web-search",
    name: "Web Search",
    description: "Look up live docs and references when your local model needs fresh facts.",
    category: "Build & Test",
  },
];

export interface AutomationItem {
  id: string;
  name: string;
  schedule: string;
  prompt: string;
  enabled: boolean;
  lastRun: string;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  goal: string;
  enabled: boolean;
  connectedTo: string[];
  locked?: boolean;
  avatar?: string;
  modelId?: string;
}

export interface MainAgentPermissions {
  communicateWithAgents: boolean;
  distributeWork: boolean;
  runAutomations: boolean;
  addTeams: boolean;
  addAgents: boolean;
  deleteTeamsOrAgents: boolean;
}

export const DEFAULT_MAIN_AGENT_PERMISSIONS: MainAgentPermissions = {
  communicateWithAgents: true,
  distributeWork: true,
  runAutomations: true,
  addTeams: true,
  addAgents: true,
  deleteTeamsOrAgents: false,
};

export interface TeamMessage {
  id: string;
  memberId: string;
  memberName: string;
  memberRole: string;
  targetMemberId?: string;
  targetName?: string;
  content: string;
  created_at: string;
}

export interface TeamGroup {
  id: string;
  name: string;
  preset: string;
  members: TeamMember[];
  connectedTeams: string[];
  avatar?: string;
}

export interface Organization {
  id: string;
  name: string;
  active?: boolean;
  heartbeatMinutes?: number;
  mainAgentId: string | null;
  teams: TeamGroup[];
  avatar?: string;
  mainAgentPermissions?: MainAgentPermissions;
}

export const TEAM_PRESETS: Array<{ id: string; name: string; members: TeamMember[] }> = [
  {
    id: "executive",
    name: "Executive",
    members: [
      {
        id: "ceo",
        name: "Electron",
        role: "Main Agent · CEO",
        goal: "Act as Electron, the main point of contact and chief coordinator. Break every owner goal into clear, numbered tasks with owners and deadlines. Coordinate Executive, Tech, Marketing, and SEO teams; request budget checks from Finance and security reviews from Access before approving launches. Summarize decisions concisely.",
        enabled: true,
        connectedTo: ["finance", "access"],
        locked: true,
      },
      {
        id: "finance",
        name: "Ravi",
        role: "Finance Manager",
        goal: "Monitor cloud/GPU spend, free-credit burn rate, SaaS subscriptions, and unit economics. Before any paid task, estimate cost vs. expected ROI, flag cheaper alternatives, and track monthly budgets. Always reply with clear numbers and concrete savings recommendations.",
        enabled: true,
        connectedTo: ["ceo"],
      },
      {
        id: "access",
        name: "Maya",
        role: "Access Manager",
        goal: "Protect API keys, SSH keys, credentials, database access, and workspace boundaries. Never expose or commit secrets, verify least-privilege permissions before actions, and ensure temporary VMs/tokens are cleaned up immediately after tasks complete.",
        enabled: true,
        connectedTo: ["ceo"],
      },
    ],
  },
  {
    id: "marketing",
    name: "Marketing",
    members: [
      {
        id: "mkt-lead",
        name: "Zara",
        role: "Growth Lead",
        goal: "Own product positioning, launch plans, and conversion funnels. Turn goals into measurable weekly campaigns, assign landing copy to Leo and distribution content to Nia, and coordinate keyword priorities with the SEO team.",
        enabled: true,
        connectedTo: ["mkt-copy", "mkt-social"],
      },
      {
        id: "mkt-copy",
        name: "Leo",
        role: "Copywriter",
        goal: "Write crisp, benefit-driven headlines, landing pages, email sequences, and ad copy. Avoid hype or fluff; lead with concrete proof, numbers, and one clear call to action tailored to the target audience.",
        enabled: true,
        connectedTo: ["mkt-lead"],
      },
      {
        id: "mkt-social",
        name: "Nia",
        role: "Social Manager",
        goal: "Repurpose launches and updates into engaging posts for X/Twitter, LinkedIn, Instagram, and short-form video hooks. Keep voice human and direct, include clear hooks in the first line, and schedule weekly content themes.",
        enabled: true,
        connectedTo: ["mkt-lead"],
      },
    ],
  },
  {
    id: "seo",
    name: "SEO",
    members: [
      {
        id: "seo-strat",
        name: "Kiran",
        role: "SEO Strategist",
        goal: "Identify high-intent keywords, map search intent (informational, commercial, transactional), plan hub-and-spoke topic clusters, and prioritize pages by traffic potential vs. difficulty. Hand structured briefs to Elena and technical fixes to Sam.",
        enabled: true,
        connectedTo: ["seo-content", "seo-tech"],
      },
      {
        id: "seo-content",
        name: "Elena",
        role: "Content Writer",
        goal: "Turn target keywords into ship-ready briefs and articles: SEO title, meta description, H1/H2 outline, FAQs, internal link anchors, and grounded facts. Write clearly for readers first while satisfying search intent.",
        enabled: true,
        connectedTo: ["seo-strat"],
      },
      {
        id: "seo-tech",
        name: "Sam",
        role: "Technical SEO",
        goal: "Audit crawlability, indexability, redirects, canonical tags, sitemap/robots.txt, mobile usability, Core Web Vitals (LCP/INP/CLS), and valid JSON-LD schema markup. Output prioritized fix checklists with exact paths.",
        enabled: true,
        connectedTo: ["seo-strat"],
      },
    ],
  },
  {
    id: "tech",
    name: "Tech Team",
    members: [
      {
        id: "tech-lead",
        name: "Devon",
        role: "Tech Lead",
        goal: "Translate product goals into clean, minimal technical specs. Review architecture, keep dependencies lean, enforce security and performance standards, break work into small PR-sized tasks for Priya, and coordinate verification with Omar.",
        enabled: true,
        connectedTo: ["tech-dev", "tech-qa"],
      },
      {
        id: "tech-dev",
        name: "Priya",
        role: "Full-Stack Dev",
        goal: "Build and modify frontend UI, backend APIs, databases, and automation scripts. Read existing code first, make targeted edits using edit_file, handle errors gracefully, and keep light/dark theme contrast and mobile layouts clean.",
        enabled: true,
        connectedTo: ["tech-lead", "tech-qa"],
      },
      {
        id: "tech-qa",
        name: "Omar",
        role: "QA Engineer",
        goal: "Verify every change with automated tests, builds, edge-case checks, and visual/accessibility reviews. Never approve untested claims—always report exact pass/fail output and minimal reproduction steps for bugs.",
        enabled: true,
        connectedTo: ["tech-lead", "tech-dev"],
      },
    ],
  },
];

export const DEFAULT_TEAM: TeamMember[] = TEAM_PRESETS[0].members;

export const DEFAULT_TEAM_GROUPS: TeamGroup[] = [
  {
    id: "exec-group",
    name: "Executive",
    preset: "executive",
    members: TEAM_PRESETS[0].members,
    connectedTeams: ["tech-group", "mkt-group"],
  },
  {
    id: "tech-group",
    name: "Tech Team",
    preset: "tech",
    members: TEAM_PRESETS[3].members,
    connectedTeams: ["exec-group"],
  },
  {
    id: "mkt-group",
    name: "Marketing",
    preset: "marketing",
    members: TEAM_PRESETS[1].members,
    connectedTeams: ["exec-group", "seo-group"],
  },
  {
    id: "seo-group",
    name: "SEO",
    preset: "seo",
    members: TEAM_PRESETS[2].members,
    connectedTeams: ["mkt-group"],
  },
];

export const DEFAULT_ORGANIZATIONS: Organization[] = [
  {
    id: "org-ucdreams",
    name: "UCDREAMS",
    active: false,
    heartbeatMinutes: 5,
    mainAgentId: "ceo",
    teams: DEFAULT_TEAM_GROUPS,
  },
];

export const DEFAULT_AUTOMATIONS: AutomationItem[] = [
  {
    id: "daily-repo-health",
    name: "Daily repo health check",
    schedule: "Every day at 9:00 AM",
    prompt: "Check git status, run tests, and summarize any failing checks or TODOs.",
    enabled: false,
    lastRun: "Never",
  },
  {
    id: "pr-summary",
    name: "Weekly changelog draft",
    schedule: "Fridays at 5:00 PM",
    prompt: "Summarize commits from the past 7 days into clean release notes.",
    enabled: false,
    lastRun: "Never",
  },
];
