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

export interface MediaAttachment {
  kind: "image" | "video" | "audio";
  url: string;
  prompt?: string;
  filename?: string;
}

export interface MessageFileAttachment {
  id: string;
  name: string;
  kind: "sheet" | "doc" | "pdf" | "video" | "audio" | "code" | "markdown" | "folder" | "file";
  sizeLabel: string;
  path?: string;
  textContent?: string;
  dataUrl?: string;
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  images?: string[]; // data URLs (screenshots pasted/attached by user)
  files?: MessageFileAttachment[]; // structured attached files/folders rendered as clickable chips
  media?: MediaAttachment[]; // generated or returned images/videos/audio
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
export type MainView = "chat" | "automations" | "plugins" | "library" | "team";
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
  // --- Light Themes ---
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
    id: "swiss-white",
    name: "Swiss White",
    mode: "light",
    bg: "#FFFFFF",
    sidebar: "#F5F5F5",
    card: "#FAFAFA",
    border: "#E5E5E5",
    fg: "#262626",
    fgStrong: "#0A0A0A",
    fgMuted: "#525252",
    fgSubtle: "#737373",
    accent: "#E11D48",
    accentFg: "#FFFFFF",
  },
  {
    id: "nordic-light",
    name: "Nordic Light",
    mode: "light",
    bg: "#F4F6F8",
    sidebar: "#E7ECEF",
    card: "#FFFFFF",
    border: "#D5DCE2",
    fg: "#3E4C59",
    fgStrong: "#1F2933",
    fgMuted: "#616E7C",
    fgSubtle: "#7B8794",
    accent: "#3D6B68",
    accentFg: "#FFFFFF",
  },
  {
    id: "pastel-soft",
    name: "Pastel Soft",
    mode: "light",
    bg: "#FDF7FA",
    sidebar: "#F4EAF3",
    card: "#FFFFFF",
    border: "#E8D7E6",
    fg: "#4C4458",
    fgStrong: "#2B2238",
    fgMuted: "#746982",
    fgSubtle: "#9A8FAA",
    accent: "#8B5CF6",
    accentFg: "#FFFFFF",
  },
  {
    id: "botanical",
    name: "Botanical",
    mode: "light",
    bg: "#F5F2EB",
    sidebar: "#E8E2D5",
    card: "#FCFBF7",
    border: "#D7CFC0",
    fg: "#4A463B",
    fgStrong: "#26231C",
    fgMuted: "#6B6557",
    fgSubtle: "#8E8777",
    accent: "#B85D3B",
    accentFg: "#FFFDF9",
  },
  {
    id: "neo-brutal-light",
    name: "Neo-Brutalism",
    mode: "light",
    bg: "#FFFBEB",
    sidebar: "#FEF3C7",
    card: "#FFFFFF",
    border: "#18181B",
    fg: "#27272A",
    fgStrong: "#09090B",
    fgMuted: "#52525B",
    fgSubtle: "#71717A",
    accent: "#EF4444",
    accentFg: "#FFFFFF",
  },
  // --- Dark Themes ---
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
  {
    id: "oled-obsidian",
    name: "Obsidian OLED",
    mode: "dark",
    bg: "#000000",
    sidebar: "#0A0A0A",
    card: "#111111",
    border: "#262626",
    fg: "#D4D4D4",
    fgStrong: "#FFFFFF",
    fgMuted: "#A3A3A3",
    fgSubtle: "#737373",
    accent: "#FFFFFF",
    accentFg: "#000000",
  },
  {
    id: "midnight-slate",
    name: "Midnight Slate",
    mode: "dark",
    bg: "#0F172A",
    sidebar: "#0B1120",
    card: "#1E293B",
    border: "#334155",
    fg: "#CBD5E1",
    fgStrong: "#F8FAFC",
    fgMuted: "#94A3B8",
    fgSubtle: "#64748B",
    accent: "#38BDF8",
    accentFg: "#082F49",
  },
  {
    id: "espresso",
    name: "Espresso Mocha",
    mode: "dark",
    bg: "#1B1613",
    sidebar: "#14100E",
    card: "#251E1A",
    border: "#3A2F29",
    fg: "#E2D5C8",
    fgStrong: "#F8EFE6",
    fgMuted: "#B09D8C",
    fgSubtle: "#827060",
    accent: "#F59E0B",
    accentFg: "#1B1613",
  },
  {
    id: "nord-dark",
    name: "Nord Arctic",
    mode: "dark",
    bg: "#2E3440",
    sidebar: "#242933",
    card: "#3B4252",
    border: "#4C566A",
    fg: "#D8DEE9",
    fgStrong: "#ECEFF4",
    fgMuted: "#A6B0C2",
    fgSubtle: "#7F8A9E",
    accent: "#88C0D0",
    accentFg: "#242933",
  },
  {
    id: "terminal-matrix",
    name: "Terminal Matrix",
    mode: "dark",
    bg: "#050A06",
    sidebar: "#030704",
    card: "#0B140D",
    border: "#1A3320",
    fg: "#A7F3B5",
    fgStrong: "#D1FAE5",
    fgMuted: "#6EE78A",
    fgSubtle: "#3B7A4B",
    accent: "#22C55E",
    accentFg: "#030704",
  },
  // --- Neon & High-Energy Themes ---
  {
    id: "cyberpunk",
    name: "Cyberpunk",
    mode: "dark",
    bg: "#0D0B14",
    sidebar: "#09070F",
    card: "#161224",
    border: "#30244D",
    fg: "#E2D9F3",
    fgStrong: "#FFFFFF",
    fgMuted: "#A794C8",
    fgSubtle: "#746199",
    accent: "#00F0FF",
    accentFg: "#09070F",
  },
  {
    id: "synthwave",
    name: "Synthwave",
    mode: "dark",
    bg: "#160F29",
    sidebar: "#100B1F",
    card: "#21163D",
    border: "#3B2868",
    fg: "#F3E8FF",
    fgStrong: "#FFFFFF",
    fgMuted: "#C4B0E0",
    fgSubtle: "#8B75B0",
    accent: "#FF4FA3",
    accentFg: "#100B1F",
  },
  {
    id: "vaporwave",
    name: "Vaporwave",
    mode: "dark",
    bg: "#18122B",
    sidebar: "#120D21",
    card: "#241B40",
    border: "#3F3169",
    fg: "#E9E3FF",
    fgStrong: "#FFFFFF",
    fgMuted: "#B7A6E3",
    fgSubtle: "#8372B0",
    accent: "#2DD4BF",
    accentFg: "#120D21",
  },
  {
    id: "acid",
    name: "Acid Graphics",
    mode: "dark",
    bg: "#09090B",
    sidebar: "#050506",
    card: "#141417",
    border: "#2E2E35",
    fg: "#E4E4E7",
    fgStrong: "#FFFFFF",
    fgMuted: "#A1A1AA",
    fgSubtle: "#71717A",
    accent: "#A3FF12",
    accentFg: "#09090B",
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
  subtitle: "304M · overtrain-v4 · SFT v12 · Q8_0 (308 MB)",
  kind: "local_gguf",
  model_path: "models/electron-ai-300m.gguf",
  model_id: "electron-ai-300m",
  bundled: true,
  context_length: 8192,
};

export const BUILTIN_LOCAL_MODELS: ModelProfile[] = [
  {
    id: "ollama-qwen2.5-0.5b",
    name: "Qwen 2.5 (0.5B)",
    subtitle: "Ollama Local · 494M · qwen2.5:0.5b (397 MB)",
    kind: "open_ai_compat",
    base_url: "http://127.0.0.1:11434/v1",
    model_id: "qwen2.5:0.5b",
    bundled: false,
    context_length: 32768,
  },
  {
    id: "ollama-smollm2-360m",
    name: "SmolLM2 (360M)",
    subtitle: "Ollama Local · 362M · smollm2:360m (725 MB)",
    kind: "open_ai_compat",
    base_url: "http://127.0.0.1:11434/v1",
    model_id: "smollm2:360m",
    bundled: false,
    context_length: 8192,
  },
];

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
  vendor: string;
  auth: "OAuth 2.0" | "API key" | "OAuth / Token";
  mcpUrl?: string;
  docsUrl?: string;
  setupSteps?: string[];
  badge?: string;
}

/**
 * Public, vendor-maintained third-party MCP integrations.
 * Core harness capabilities (local runtime, workspace files, shell, browser,
 * web search, and MCP client) are preinstalled and intentionally excluded here.
 */
export const PLUGIN_CATALOG: PluginEntry[] = [
  {
    id: "higgsfield",
    name: "Higgsfield AI",
    description: "Official hosted MCP server for AI image & video generation workflows with your Higgsfield account.",
    category: "Design & Creative",
    vendor: "Higgsfield",
    auth: "OAuth 2.0",
    mcpUrl: "https://mcp.higgsfield.ai/mcp",
    docsUrl: "https://higgsfield.ai",
    setupSteps: [
      "Keep the official MCP URL pre-filled above (https://mcp.higgsfield.ai/mcp).",
      "Sign in to your Higgsfield account and generate an API / OAuth access token (or run @higgsfield/cli).",
      "Paste the Bearer token below and click Test & Connect.",
    ],
    badge: "Featured",
  },
  {
    id: "figma",
    name: "Figma",
    description: "Inspect frames, layout metadata, design tokens, variables, and components directly from Figma files.",
    category: "Design & Creative",
    vendor: "Figma",
    auth: "OAuth 2.0",
    docsUrl: "https://www.figma.com/developers/api#access-tokens",
    setupSteps: [
      "Open Figma → Account Settings → Security → Personal access tokens.",
      "Generate a token with File content (read) permission.",
      "Enter your Figma MCP server URL and paste the token below.",
    ],
  },
  {
    id: "google-sheets",
    name: "Google Sheets",
    description: "Official Google-managed MCP server to read, write, and analyze spreadsheets with your Google account.",
    category: "Google Workspace",
    vendor: "Google",
    auth: "OAuth 2.0",
    mcpUrl: "https://sheetsmcp.googleapis.com/mcp/v1",
    docsUrl: "https://console.cloud.google.com/apis/library/sheets.googleapis.com",
    setupSteps: [
      "Open Google Cloud Console and enable sheets.googleapis.com & sheetsmcp.googleapis.com.",
      "Create an OAuth 2.0 token with the Google Sheets scope (e.g. via OAuth Playground or gcloud).",
      "Keep the official URL above, paste the Bearer token, and click Test & Connect.",
    ],
  },
  {
    id: "google-drive",
    name: "Google Drive",
    description: "Browse, search, and read files and folders inside Google Drive with inherited user permissions.",
    category: "Google Workspace",
    vendor: "Google",
    auth: "OAuth 2.0",
    docsUrl: "https://console.cloud.google.com/apis/library/drive.googleapis.com",
    setupSteps: [
      "Enable the Google Drive API & Drive MCP API in Google Cloud Console.",
      "Generate an OAuth 2.0 access token with Drive read/file scope.",
      "Enter the Google Drive MCP endpoint URL and paste the token below.",
    ],
  },
  {
    id: "gmail",
    name: "Gmail",
    description: "Search threads, draft replies, and organize inbox messages via Google's official MCP server.",
    category: "Google Workspace",
    vendor: "Google",
    auth: "OAuth 2.0",
    docsUrl: "https://console.cloud.google.com/apis/library/gmail.googleapis.com",
    setupSteps: [
      "Enable the Gmail API in Google Cloud Console.",
      "Generate an OAuth 2.0 access token with Gmail scopes.",
      "Enter the Gmail MCP endpoint URL and paste the token below.",
    ],
  },
  {
    id: "google-docs",
    name: "Google Docs",
    description: "Read, summarize, draft, and edit Google Docs documents directly inside your conversations.",
    category: "Google Workspace",
    vendor: "Google",
    auth: "OAuth 2.0",
    docsUrl: "https://console.cloud.google.com/apis/library/docs.googleapis.com",
    setupSteps: [
      "Enable the Google Docs API in Google Cloud Console.",
      "Generate an OAuth 2.0 access token with Docs scope.",
      "Enter the Google Docs MCP endpoint URL and paste the token below.",
    ],
  },
  {
    id: "google-calendar",
    name: "Google Calendar",
    description: "Check availability, list upcoming meetings, and create or update calendar events.",
    category: "Google Workspace",
    vendor: "Google",
    auth: "OAuth 2.0",
    docsUrl: "https://console.cloud.google.com/apis/library/calendar-json.googleapis.com",
    setupSteps: [
      "Enable the Google Calendar API in Google Cloud Console.",
      "Generate an OAuth 2.0 access token with Calendar scope.",
      "Enter the Google Calendar MCP endpoint URL and paste the token below.",
    ],
  },
  {
    id: "github",
    name: "GitHub",
    description: "Official GitHub MCP server for repositories, pull requests, issues, diffs, and Actions status.",
    category: "Engineering & Cloud",
    vendor: "GitHub",
    auth: "OAuth / Token",
    mcpUrl: "https://api.githubcopilot.com/mcp/",
    docsUrl: "https://github.com/settings/tokens",
    setupSteps: [
      "Open GitHub → Settings → Developer settings → Personal access tokens.",
      "Create a fine-grained or classic token with repo & read:org scopes.",
      "Paste the token below (starts with ghp_ or github_pat_) and click Test & Connect.",
    ],
  },
  {
    id: "supabase",
    name: "Supabase",
    description: "Manage projects, inspect Postgres schemas, run queries, and configure auth via Supabase MCP.",
    category: "Engineering & Cloud",
    vendor: "Supabase",
    auth: "OAuth / Token",
    mcpUrl: "https://mcp.supabase.com/mcp",
    docsUrl: "https://supabase.com/dashboard/account/tokens",
    setupSteps: [
      "Open Supabase Dashboard → Account Preferences → Access Tokens.",
      "Generate a new Personal Access Token (starts with sbp_).",
      "Paste the token below and click Test & Connect.",
    ],
  },
  {
    id: "cloudflare",
    name: "Cloudflare",
    description: "Manage Workers, DNS records, KV storage, and edge infrastructure with Cloudflare's official MCP.",
    category: "Engineering & Cloud",
    vendor: "Cloudflare",
    auth: "OAuth 2.0",
    docsUrl: "https://dash.cloudflare.com/profile/api-tokens",
    setupSteps: [
      "Open Cloudflare Dashboard → My Profile → API Tokens.",
      "Create a scoped API token for Workers, DNS, or KV access.",
      "Enter your Cloudflare MCP endpoint URL and paste the token below.",
    ],
  },
  {
    id: "sentry",
    name: "Sentry",
    description: "Fetch and analyze production errors, stack traces, and performance issues directly in chat.",
    category: "Engineering & Cloud",
    vendor: "Sentry",
    auth: "OAuth 2.0",
    docsUrl: "https://sentry.io/settings/account/api/auth-tokens/",
    setupSteps: [
      "Open Sentry → Settings → Account → API → Auth Tokens.",
      "Create a token with project:read, event:read, and issue:read scopes.",
      "Enter your Sentry MCP URL and paste the token below.",
    ],
  },
  {
    id: "notion",
    name: "Notion",
    description: "Search, read, and update Notion pages, project databases, wikis, and team specs.",
    category: "Productivity & Payments",
    vendor: "Notion",
    auth: "OAuth 2.0",
    docsUrl: "https://www.notion.so/profile/integrations",
    setupSteps: [
      "Open Notion → Settings & members → Connections → Develop or manage integrations.",
      "Create an internal integration, copy its secret (ntn_... / secret_...), and share pages with it.",
      "Enter your Notion MCP URL and paste the secret below.",
    ],
  },
  {
    id: "linear",
    name: "Linear",
    description: "Triage issues, inspect cycles, update backlogs, and track project milestones via Linear MCP.",
    category: "Productivity & Payments",
    vendor: "Linear",
    auth: "OAuth 2.0",
    mcpUrl: "https://mcp.linear.app/mcp",
    docsUrl: "https://linear.app/settings/api",
    setupSteps: [
      "Open Linear → Settings → Security & access → Personal API keys.",
      "Create a new API key (starts with lin_api_).",
      "Keep the official URL above, paste the key below, and click Test & Connect.",
    ],
  },
  {
    id: "slack",
    name: "Slack",
    description: "Search workspace channels, read thread context, and post updates using Slack's official MCP.",
    category: "Productivity & Payments",
    vendor: "Slack",
    auth: "OAuth 2.0",
    docsUrl: "https://api.slack.com/apps",
    setupSteps: [
      "Open api.slack.com/apps → Create a Slack App and install it to your workspace.",
      "Copy your Bot User OAuth Token (xoxb-...) with channels:history & chat:write scopes.",
      "Enter your Slack MCP URL and paste the token below.",
    ],
  },
  {
    id: "stripe",
    name: "Stripe",
    description: "Inspect customers, invoices, subscriptions, products, and payment logs via Stripe's official MCP.",
    category: "Productivity & Payments",
    vendor: "Stripe",
    auth: "OAuth / Token",
    mcpUrl: "https://mcp.stripe.com",
    docsUrl: "https://dashboard.stripe.com/apikeys",
    setupSteps: [
      "Open Stripe Dashboard → Developers → API keys.",
      "Create a restricted key (rk_...) with only the read/write permissions you want.",
      "Keep https://mcp.stripe.com above, paste the key below, and click Test & Connect.",
    ],
  },
];

export interface AutomationRun {
  id: string;
  at: number; // unix ms
  status: "running" | "ok" | "error";
  summary?: string;
  convId?: string;
}

export interface AutomationItem {
  id: string;
  name: string;
  schedule: string; // human-readable summary
  prompt: string;
  enabled: boolean;
  lastRun: string;
  // Real scheduler fields
  frequency?: "daily" | "weekly" | "interval";
  dailyTimes?: string[]; // 24h "HH:MM" list, e.g. ["09:00", "13:00", "17:00", "21:00"]
  weeklyDay?: number; // 0=Sun..6=Sat (legacy single day)
  weeklyDays?: number[]; // 0=Sun..6=Sat (multi-select, e.g. [1, 3, 5] for Mon, Wed, Fri)
  weeklyTime?: string; // "HH:MM"
  intervalMinutes?: number;
  modelId?: string;
  runMode?: "new_chat" | "same_chat";
  lastRunAt?: number;
  lastRunConvId?: string;
  lastTriggeredSlot?: string;
  runs?: AutomationRun[];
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
