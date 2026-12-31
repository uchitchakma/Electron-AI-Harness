import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  AtSign,
  Building2,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Cpu,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  Music,
  Folder,
  GitFork,
  Globe,
  HardDrive,
  KeyRound,
  LayoutGrid,
  Library,
  Mic,
  MicOff,
  MoreVertical,
  PanelLeft,
  PanelRight,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Shield,
  Square,
  SquarePen,
  TextSearch,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  BUNDLED_MODEL,
  BUILTIN_LOCAL_MODELS,
  DEFAULT_AUTOMATIONS,
  DEFAULT_ORGANIZATIONS,
  DEFAULT_SETTINGS,
  TEAM_PRESETS,
  THEME_PRESETS,
  type AgentMode,
  type AppSettings,
  type AutomationItem,
  type Conversation,
  type MainView,
  type Message,
  type ModelProfile,
  type Organization,
  type TeamMessage,
} from "./types";
import { relativeTime, sendTurn, uid } from "./bridge";
import { MessageRow } from "./components/MessageRow";
import { SettingsModal, type SettingsTab } from "./components/SettingsModal";
import { PluginsView } from "./components/PluginsView";
import { LibraryView } from "./components/LibraryView";
import {
  listLibraryItems,
  syncConversationsToLibrary,
  type LibraryItem,
} from "./libraryStore";
import { AutomationsView, formatScheduleSummary, getDueSlotKey } from "./components/AutomationsView";
import { RightPanel, type LiveBrowserState } from "./components/RightPanel";
import { TeamView } from "./components/TeamView";
import { ElectronLogo } from "./components/ElectronLogo";
import { MediaPreviewModal, type PreviewMediaItem } from "./components/MediaPreviewModal";
import { CredentialsVaultModal } from "./components/CredentialsVaultModal";
import { OnboardingModal } from "./components/OnboardingModal";
import {
  ProjectSettingsModal,
  type ProjectPermissionSettings,
} from "./components/ProjectSettingsModal";
import { useVoiceInput } from "./hooks/useVoiceInput";
import { BUILTIN_SKILLS } from "./skills";
import { sendHarnessNotification } from "./notifications";
import { loadShortcuts, matchesShortcut } from "./shortcuts";
import { estimateTokens, recordUsageEvent } from "./usage";

const STORAGE_MODELS = "eai_harness_models_v1";
const STORAGE_ACTIVE_MODEL = "eai_harness_active_model_v1";
const STORAGE_CONVS = "eai_harness_conversations_v2";
const STORAGE_ACTIVE_CONV = "eai_harness_active_conv_v1";
const STORAGE_WORKSPACE = "eai_harness_workspace_v1";
const STORAGE_SETTINGS = "eai_harness_settings_v2";
const STORAGE_PLUGINS = "eai_harness_plugins_v1";
const STORAGE_AUTOMATIONS = "eai_harness_automations_v1";
const STORAGE_PROJECTS = "eai_harness_projects_v1";
const STORAGE_ORGS = "eai_harness_orgs_v2";
const STORAGE_TEAM_MSGS = "eai_harness_team_msgs_v1";
const STORAGE_ONBOARDING = "eai_harness_onboarding_done_v1";

interface ProjectItem {
  id: string;
  name: string;
  path: string;
  description?: string;
  folders?: string[];
  permissions?: ProjectPermissionSettings;
  pinned?: boolean;
  deleted?: boolean;
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function projectNameFromPath(path: string): string {
  const cleaned = path.replace(/[\\/]+$/, "");
  if (!cleaned || cleaned === ".") return "Electron Harness";
  return cleaned.split(/[\\/]/).pop() || "Workspace";
}

function getModelProviderLabel(m: ModelProfile): string {
  if (m.bundled || m.kind === "local_gguf") return "Built-in";
  const url = (m.base_url ?? "").toLowerCase();
  if (url.includes("opencode.ai")) return "OpenCode Zen";
  if (url.includes("api.groq.com")) return "Groq";
  if (url.includes("openrouter.ai")) return "OpenRouter";
  if (url.includes("generativelanguage.googleapis.com")) return "Google Gemini";
  if (url.includes("api.openai.com")) return "OpenAI";
  if (url.includes("11434")) return "Ollama";
  const parts = m.subtitle.split("·").map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1) return parts[parts.length - 1];
  try {
    if (m.base_url) return new URL(m.base_url).hostname.replace(/^www\./, "");
  } catch {
    // ignore malformed URL
  }
  return "Other";
}

function groupModelsByProvider(models: ModelProfile[]): Array<{ provider: string; items: ModelProfile[] }> {
  const map = new Map<string, ModelProfile[]>();
  for (const m of models) {
    const provider = getModelProviderLabel(m);
    const list = map.get(provider);
    if (list) list.push(m);
    else map.set(provider, [m]);
  }
  const groups = Array.from(map.entries()).map(([provider, items]) => ({ provider, items }));
  groups.sort((a, b) => {
    if (a.provider === "Built-in") return -1;
    if (b.provider === "Built-in") return 1;
    return 0;
  });
  return groups;
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadJson<Partial<AppSettings>>(STORAGE_SETTINGS, {}),
  }));
  const [models, setModels] = useState<ModelProfile[]>(() => {
    const saved = loadJson<ModelProfile[]>(STORAGE_MODELS, []).filter((m) => {
      if (m.id === BUNDLED_MODEL.id) return true;
      const isOldElectronGguf =
        m.kind === "local_gguf" &&
        (m.bundled === true ||
          /electron[-_\s]?300m|electron[-_\s]?ai[-_\s]?v\d+/i.test(
            `${m.id} ${m.name} ${m.model_path || ""}`
          ) ||
          /\bsft\s*v([1-9]|1\d|2[0-2])\b/i.test(`${m.name} ${m.subtitle || ""}`));
      return !isOldElectronGguf;
    });
    const merged = saved.some((m) => m.id === BUNDLED_MODEL.id)
      ? saved.map((m) =>
          m.id === BUNDLED_MODEL.id
            ? { ...BUNDLED_MODEL, enabled: m.enabled }
            : m
        )
      : [BUNDLED_MODEL, ...saved];
    for (const lm of BUILTIN_LOCAL_MODELS) {
      if (!merged.some((m) => m.id === lm.id)) {
        merged.push(lm);
      }
    }
    return merged;
  });
  const [activeModelId, setActiveModelId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ACTIVE_MODEL);
      return saved ? saved.replace(/^"|"$/g, "") : BUNDLED_MODEL.id;
    } catch {
      return BUNDLED_MODEL.id;
    }
  });
  const [thinkingOpen, setThinkingOpen] = useState(false);
  const [thinkingStatus, setThinkingStatus] = useState("Starting…");
  const [thinkingLogs, setThinkingLogs] = useState<string[]>([]);
  const [thinkingSec, setThinkingSec] = useState(0);
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);
  const [mentionMenuOpen, setMentionMenuOpen] = useState(false);
  const [queuedMessages, setQueuedMessages] = useState<
    Array<{ id: string; text: string; images?: string[] }>
  >([]);
  const userStoppedRef = useRef(false);
  const forcedNextRef = useRef<{ id: string; text: string; images?: string[] } | null>(null);
  const folderAttachInputRef = useRef<HTMLInputElement>(null);
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadJson<Conversation[]>(STORAGE_CONVS, [])
  );
  const [activeConvId, setActiveConvId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_ACTIVE_CONV) || null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      if (activeConvId) localStorage.setItem(STORAGE_ACTIVE_CONV, activeConvId);
      else localStorage.removeItem(STORAGE_ACTIVE_CONV);
    } catch {
      // ignore storage errors
    }
  }, [activeConvId]);

  // Live background processes (poll /api/agent/tasks every 4s) for the collapsible chat bar
  const [bgProcesses, setBgProcesses] = useState<Array<{ id: string; command: string; running: boolean; startedAt: number }>>([]);
  const [bgDrawerOpen, setBgDrawerOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    const poll = () => {
      void fetch("/api/agent/tasks")
        .then((r) => r.json())
        .then((d) => {
          if (alive && d?.ok && Array.isArray(d.tasks)) setBgProcesses(d.tasks);
        })
        .catch(() => {});
    };
    poll();
    const id = window.setInterval(poll, 4000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);
  const stopBgProcess = async (taskId: string) => {
    try {
      await fetch("/api/agent/tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "kill_task", args: { id: taskId }, workspacePath }),
      });
      setBgProcesses((prev) => prev.map((t) => (t.id === taskId ? { ...t, running: false } : t)));
    } catch {
      // ignore
    }
  };
  const [workspacePath, setWorkspacePath] = useState<string>(() =>
    loadJson<string>(STORAGE_WORKSPACE, ".")
  );
  const [projects, setProjects] = useState<ProjectItem[]>(() => {
    const saved = loadJson<ProjectItem[]>(STORAGE_PROJECTS, []);
    const publicProj: ProjectItem = { id: "public", name: "Public", path: "public" };
    const hasPublic = saved.some(
      (p) => p.id === "public" || p.name.toLowerCase() === "public"
    );
    if (saved.length === 0) return [publicProj];
    return hasPublic ? saved : [publicProj, ...saved];
  });
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({
    public: true,
  });
  const [addingProject, setAddingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectPath, setNewProjectPath] = useState("");
  const [openConvMenuId, setOpenConvMenuId] = useState<string | null>(null);
  const [openProjMenuId, setOpenProjMenuId] = useState<string | null>(null);
  const [openOrgMenuId, setOpenOrgMenuId] = useState<string | null>(null);
  const [orgManageSignal, setOrgManageSignal] = useState(0);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [deletedModalOpen, setDeletedModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchScope, setSearchScope] = useState<"all" | "projects" | "chats" | "messages">("all");
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState("");
  const [inChatMatchIdx, setInChatMatchIdx] = useState(0);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone: "danger" | "accent";
    onConfirm: () => void;
  } | null>(null);
  const handlePickProjectFolder = async () => {
    const w = window as unknown as {
      showDirectoryPicker?: () => Promise<{ name: string }>;
    };
    if (typeof w.showDirectoryPicker === "function") {
      try {
        const dir = await w.showDirectoryPicker();
        if (dir?.name) {
          setNewProjectPath(dir.name);
          if (!newProjectName.trim()) setNewProjectName(dir.name);
        }
      } catch {
        // user cancelled
      }
      return;
    }
    const inp = document.createElement("input");
    inp.type = "file";
    (inp as unknown as { webkitdirectory: boolean }).webkitdirectory = true;
    inp.onchange = () => {
      const f = inp.files?.[0];
      const rel = (f as unknown as { webkitRelativePath?: string })?.webkitRelativePath ?? "";
      const folder = rel.split("/")[0] || f?.name || "";
      if (folder) {
        setNewProjectPath(folder);
        if (!newProjectName.trim()) setNewProjectName(folder);
      }
    };
    inp.click();
  };
  const [installedPlugins, setInstalledPlugins] = useState<string[]>(() => {
    const legacy = new Set([
      "llama-cpp-runtime",
      "workspace-fs",
      "shell-runner",
      "mcp-bridge",
      "github-connector",
      "browser-preview",
      "web-search",
    ]);
    return loadJson<string[]>(STORAGE_PLUGINS, []).filter((id) => !legacy.has(id));
  });
  const [automations, setAutomations] = useState<AutomationItem[]>(() =>
    loadJson<AutomationItem[]>(STORAGE_AUTOMATIONS, DEFAULT_AUTOMATIONS)
  );
  const [orgs, setOrgs] = useState<Organization[]>(() => {
    const saved = loadJson<Organization[]>(STORAGE_ORGS, []);
    const base = saved.length > 0 ? saved : DEFAULT_ORGANIZATIONS;
    // Keep main agent undeletable & default to "Electron", while letting user rename it
    return base.map((org) => {
      const targetMainId =
        org.mainAgentId ?? org.teams[0]?.members[0]?.id ?? null;
      return {
        ...org,
        active: org.active === true,
        heartbeatMinutes: org.heartbeatMinutes ?? 5,
        mainAgentId: targetMainId,
        teams: org.teams.map((t) => ({
          ...t,
          members: t.members.map((m) =>
            m.id === targetMainId || m.id === "ceo"
              ? {
                  ...m,
                  name: !m.name || m.name === "Aria" ? "Electron" : m.name,
                  role: m.role === "CEO" ? "Main Agent · CEO" : m.role,
                  enabled: true,
                  locked: true,
                }
              : m
          ),
        })),
      };
    });
  });
  const [activeOrgId, setActiveOrgId] = useState<string>(() => {
    const saved = loadJson<Organization[]>(STORAGE_ORGS, []);
    return saved[0]?.id ?? DEFAULT_ORGANIZATIONS[0].id;
  });
  const [activeTeamId, setActiveTeamId] = useState<string>(() => {
    const saved = loadJson<Organization[]>(STORAGE_ORGS, []);
    return saved[0]?.teams[0]?.id ?? DEFAULT_ORGANIZATIONS[0].teams[0].id;
  });
  const [addingOrg, setAddingOrg] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");
  const [openSections, setOpenSections] = useState({
    pinned: true,
    orgs: true,
    projects: true,
    convs: true,
  });
  const toggleSection = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  const createOrgFromPresets = (orgName: string, presetIds: string[]) => {
    const newOrgId = uid();
    const builtTeams = presetIds
      .map((pid) => TEAM_PRESETS.find((p) => p.id === pid))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map((p) => {
        const tid = uid();
        return {
          id: tid,
          name: p.name,
          preset: p.id,
          connectedTeams: [] as string[],
          members: p.members.map((m) => ({
            ...m,
            id: `${tid}-${m.id}`,
            connectedTo: m.connectedTo.map((cid) => `${tid}-${cid}`),
          })),
        };
      });
    const firstTeamId = builtTeams[0]?.id ?? "";
    const withLinks = builtTeams.map((t, idx) => ({
      ...t,
      connectedTeams: idx === 0 ? builtTeams.slice(1).map((x) => x.id) : [firstTeamId],
    }));
    const created: Organization = {
      id: newOrgId,
      name: orgName,
      active: true,
      mainAgentId: withLinks[0]?.members[0]?.id ?? null,
      teams: withLinks,
    };
    setOrgs((prev) => [...prev, created]);
    setActiveOrgId(newOrgId);
    setActiveTeamId(firstTeamId);
    setNewOrgName("");
    setAddingOrg(false);
    setView("team");
  };
  const [teamMessages, setTeamMessages] = useState<TeamMessage[]>(() =>
    loadJson<TeamMessage[]>(STORAGE_TEAM_MSGS, [])
  );
  const [view, setView] = useState<MainView>("chat");
  const [mode, setMode] = useState<AgentMode>("turbo");
  const [input, setInput] = useState("");
  const inputBeforeVoiceRef = useRef<string | null>(null);
  const voice = useVoiceInput({
    onFinalText: (chunk) => {
      setInput((prev) => {
        const trimmed = prev.trimEnd();
        return trimmed ? `${trimmed} ${chunk}` : chunk;
      });
    },
  });
  const formatVoiceTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };
  const handleToggleVoice = () => {
    if (voice.listening) {
      voice.stop();
      inputBeforeVoiceRef.current = null;
      inputRef.current?.focus();
    } else {
      inputBeforeVoiceRef.current = input;
      voice.start();
    }
  };
  const handleCancelVoice = () => {
    voice.stop();
    if (inputBeforeVoiceRef.current !== null) {
      setInput(inputBeforeVoiceRef.current);
      inputBeforeVoiceRef.current = null;
    }
    inputRef.current?.focus();
  };
  const [attachedImages, setAttachedImages] = useState<string[]>([]);
  const [brokenImages, setBrokenImages] = useState<Record<number, boolean>>({});
  const [attachedFiles, setAttachedFiles] = useState<
    Array<{
      id: string;
      name: string;
      kind: "sheet" | "doc" | "pdf" | "video" | "audio" | "code" | "markdown" | "folder" | "file";
      sizeLabel: string;
      path?: string;
      textContent?: string;
      dataUrl?: string;
    }>
  >([]);
  const [composerPreview, setComposerPreview] = useState<PreviewMediaItem | null>(null);
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const refreshLibrary = useCallback(() => {
    void listLibraryItems().then(setLibraryItems);
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => {
      void syncConversationsToLibrary(conversations).then(() => {
        void listLibraryItems().then(setLibraryItems);
      });
    }, 250);
    return () => window.clearTimeout(t);
  }, [conversations]);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [liveBrowser, setLiveBrowser] = useState<LiveBrowserState | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const dragCounterRef = useRef(0);

  const classifyFileKind = (
    name: string,
    mime = ""
  ): "sheet" | "doc" | "pdf" | "video" | "audio" | "code" | "markdown" | "file" => {
    const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
    if (["xlsx", "xls", "xlsm", "ods", "csv", "tsv", "numbers"].includes(ext) || /spreadsheet|excel|csv/i.test(mime)) return "sheet";
    if (["pdf"].includes(ext) || mime === "application/pdf") return "pdf";
    if (["doc", "docx", "odt", "rtf", "pages"].includes(ext) || /wordprocessing|msword/i.test(mime)) return "doc";
    if (["mp4", "webm", "mov", "mkv", "avi", "m4v"].includes(ext) || mime.startsWith("video/")) return "video";
    if (["mp3", "wav", "m4a", "ogg", "flac", "aac", "opus"].includes(ext) || mime.startsWith("audio/")) return "audio";
    if (["md", "mdx", "markdown", "txt", "log"].includes(ext)) return "markdown";
    if (
      [
        "html", "htm", "css", "scss", "sass", "less", "js", "mjs", "cjs", "jsx",
        "ts", "tsx", "py", "rs", "go", "java", "kt", "swift", "c", "cpp", "h",
        "hpp", "cs", "php", "rb", "sh", "zsh", "bash", "sql", "json", "yml",
        "yaml", "toml", "xml", "svg", "env", "ini", "graphql", "vue", "svelte",
      ].includes(ext)
    ) return "code";
    return "file";
  };

  const formatBytesLabel = (bytes: number) =>
    bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;

  const attachDroppedFiles = async (fileList: FileList | File[], dtItems?: DataTransferItemList) => {
    const nextChips: Array<{
      id: string;
      name: string;
      kind: "sheet" | "doc" | "pdf" | "video" | "audio" | "code" | "markdown" | "folder" | "file";
      sizeLabel: string;
      path?: string;
      textContent?: string;
      dataUrl?: string;
    }> = [];

    // 1. Detect dropped folders via webkitGetAsEntry first
    const folderNames = new Set<string>();
    if (dtItems && dtItems.length > 0) {
      for (let i = 0; i < dtItems.length; i++) {
        const item = dtItems[i];
        const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => { isDirectory?: boolean; name?: string; fullPath?: string } | null }).webkitGetAsEntry?.();
        if (entry?.isDirectory) {
          const fname = entry.name || "Folder";
          folderNames.add(fname);
          const fObj = item.getAsFile() as (File & { path?: string }) | null;
          nextChips.push({
            id: uid(),
            name: fname,
            kind: "folder",
            sizeLabel: "Folder",
            path: fObj?.path || entry.fullPath || fname,
          });
        }
      }
    }

    // 2. Process all files as clean UI chips (never dump raw binary bytes into the textarea!)
    const files = Array.from(fileList);
    for (const file of files) {
      if (folderNames.has(file.name) && file.size === 0) continue;
      if (file.type.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|svg|heic|heif|tiff?)$/i.test(file.name)) {
        const dataUrl = await new Promise<string | null>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(file);
        });
        // Verify browser can actually render this image format; otherwise attach as a clean file chip
        const canRender = dataUrl
          ? await new Promise<boolean>((resolve) => {
              const probe = new Image();
              probe.onload = () => resolve(true);
              probe.onerror = () => resolve(false);
              probe.src = dataUrl;
            })
          : false;
        if (dataUrl && canRender) {
          setAttachedImages((prev) => [...prev, dataUrl]);
        } else {
          nextChips.push({
            id: uid(),
            name: file.name || "image",
            kind: "file",
            sizeLabel: formatBytesLabel(file.size),
            path: (file as File & { path?: string }).path || undefined,
            dataUrl: dataUrl ?? undefined,
          });
        }
        continue;
      }

      const kind = classifyFileKind(file.name, file.type);
      const isPlainTextReadable =
        (kind === "code" || kind === "markdown" || /\.csv$|\.tsv$/i.test(file.name)) &&
        file.size <= 512 * 1024;
      const nativePath = (file as File & { path?: string }).path;
      let textContent: string | undefined;
      if (isPlainTextReadable) {
        try {
          const raw = await file.text();
          // Double-check against binary NUL bytes before keeping text
          if (!raw.includes("\u0000")) {
            textContent = raw.length > 10000 ? `${raw.slice(0, 10000)}\n…(truncated)` : raw;
          }
        } catch {
          // ignore
        }
      }
      let dataUrl: string | undefined;
      if ((kind === "video" || kind === "audio" || kind === "pdf") && file.size <= 12 * 1024 * 1024) {
        dataUrl = await new Promise<string | null>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(file);
        }) ?? undefined;
      }
      nextChips.push({
        id: uid(),
        name: file.name,
        kind,
        sizeLabel: formatBytesLabel(file.size),
        path: nativePath || undefined,
        textContent,
        dataUrl,
      });
    }
    if (nextChips.length > 0) {
      setAttachedFiles((prev) => [...prev, ...nextChips]);
    }
    setView("chat");
    inputRef.current?.focus();
  };
  const [busy, setBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 1024
  );
  const [inspectorOpen, setInspectorOpen] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 1024
  );

  // Auto-close both drawers whenever viewport crosses from desktop to mobile width
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 1023px)");
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setSidebarOpen(false);
        setInspectorOpen(false);
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [collapsedProviders, setCollapsedProviders] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem("eai_harness_collapsed_providers_v1");
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const toggleProviderCollapsed = (provider: string) => {
    setCollapsedProviders((prev) => {
      const next = { ...prev, [provider]: !prev[provider] };
      try {
        localStorage.setItem("eai_harness_collapsed_providers_v1", JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (settingsOpen) return;
      const list = loadShortcuts();
      const hit = (id: string) => {
        const s = list.find((x) => x.id === id);
        return s?.combo ? matchesShortcut(e, s.combo) : false;
      };
      if (hit("global_search")) {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (hit("find_in_chat") && view === "chat" && activeConvId) {
        e.preventDefault();
        setInChatSearchOpen(true);
      } else if (hit("new_conversation")) {
        e.preventDefault();
        handleNewChat();
      } else if (hit("open_automations")) {
        e.preventDefault();
        setView("automations");
      } else if (hit("open_settings")) {
        e.preventDefault();
        setSettingsTab("general");
        setSettingsOpen(true);
      } else if (hit("open_shortcuts")) {
        e.preventDefault();
        setSettingsTab("shortcuts");
        setSettingsOpen(true);
      } else if (hit("focus_input")) {
        e.preventDefault();
        setView("chat");
        inputRef.current?.focus();
      } else if (hit("toggle_sidebar")) {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (hit("toggle_right_panel")) {
        e.preventDefault();
        setInspectorOpen((v) => !v);
      } else if (hit("toggle_voice")) {
        e.preventDefault();
        if (voice.listening) voice.stop();
        else voice.start();
      } else if (hit("cancel_generation") && busy) {
        e.preventDefault();
        userStoppedRef.current = true;
        abortRef.current?.abort();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, activeConvId, settingsOpen, busy, voice.listening]);
  const [onboardingOpen, setOnboardingOpen] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_ONBOARDING) !== "1";
    } catch {
      return false;
    }
  });
  const finishOnboarding = () => {
    setOnboardingOpen(false);
    try {
      localStorage.setItem(STORAGE_ONBOARDING, "1");
    } catch {
      // ignore storage errors
    }
  };

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const composerLeftMenuRef = useRef<HTMLDivElement>(null);
  const composerRightMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!modelMenuOpen && !attachMenuOpen && !modeMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        (modelMenuOpen || attachMenuOpen) &&
        composerLeftMenuRef.current &&
        !composerLeftMenuRef.current.contains(target)
      ) {
        setModelMenuOpen(false);
        setAttachMenuOpen(false);
      }
      if (
        modeMenuOpen &&
        composerRightMenuRef.current &&
        !composerRightMenuRef.current.contains(target)
      ) {
        setModeMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setModelMenuOpen(false);
        setAttachMenuOpen(false);
        setModeMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [modelMenuOpen, attachMenuOpen, modeMenuOpen]);

  const activeModel = models.find((m) => m.id === activeModelId) ?? BUNDLED_MODEL;
  const activeConv = conversations.find((c) => c.id === activeConvId) ?? null;
  const projectLabel = useMemo(() => projectNameFromPath(workspacePath), [workspacePath]);

  // Apply live theme CSS variables (strictly match themeMode so light/dark never clash)
  useEffect(() => {
    const rawPreset =
      THEME_PRESETS.find((p) => p.id === settings.presetId) ?? THEME_PRESETS[0];
    const preset =
      settings.themeMode === "light" && rawPreset.mode !== "light"
        ? THEME_PRESETS.find((p) => p.id === "everforest")!
        : settings.themeMode === "dark" && rawPreset.mode !== "dark"
          ? THEME_PRESETS.find((p) => p.id === "graphite")!
          : rawPreset;
    const isLight = (hex: string) => {
      const m = hex.trim().match(/^#?([0-9a-f]{6})$/i);
      if (!m) return preset.mode === "light";
      const n = parseInt(m[1], 16);
      const r = (n >> 16) & 255;
      const g = (n >> 8) & 255;
      const b = n & 255;
      return 0.299 * r + 0.587 * g + 0.114 * b > 140;
    };
    const presetIsLight = preset.mode === "light";
    const bgCandidate = settings.customBg?.trim() || "";
    const fgCandidate = settings.customFg?.trim() || "";
    const bg = bgCandidate && isLight(bgCandidate) === presetIsLight ? bgCandidate : preset.bg;
    const fg = fgCandidate && isLight(fgCandidate) !== presetIsLight ? fgCandidate : preset.fg;
    const accent = settings.customAccent?.trim() || preset.accent;

    const root = document.documentElement;
    root.dataset.theme = preset.mode;
    root.style.setProperty("--bg", bg);
    root.style.setProperty("--bg-sidebar", preset.sidebar);
    root.style.setProperty("--bg-card", preset.card);
    root.style.setProperty("--border", preset.border);
    root.style.setProperty("--fg", fg);
    root.style.setProperty("--fg-strong", preset.fgStrong);
    root.style.setProperty("--fg-muted", preset.fgMuted);
    root.style.setProperty("--fg-subtle", preset.fgSubtle);
    root.style.setProperty("--accent", accent);
    root.style.setProperty("--accent-fg", preset.accentFg);
    root.style.setProperty("--accent-soft", `${accent}1f`);
    root.style.setProperty("--font-size-base", `${settings.fontSize}px`);
  }, [settings]);

  useEffect(() => {
    localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    localStorage.setItem(STORAGE_MODELS, JSON.stringify(models));
  }, [models]);

  useEffect(() => {
    localStorage.setItem(STORAGE_ACTIVE_MODEL, activeModelId);
  }, [activeModelId]);

  useEffect(() => {
    if (!busy) return;
    setThinkingSec(0);
    const id = window.setInterval(() => setThinkingSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [busy]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONVS, JSON.stringify(conversations));
    } catch {
      // QuotaExceededError (e.g. large PDF/video/image dataUrls): keep full media live in memory
      // and persist a lightweight copy without heavy base64 blobs so the app NEVER crashes.
      try {
        const light = conversations.map((c) => ({
          ...c,
          messages: c.messages.map((m) => ({
            ...m,
            images: m.images && m.images.length > 0 ? undefined : m.images,
            files: m.files?.map(({ dataUrl: _omit, ...rest }) => rest),
          })),
        }));
        localStorage.setItem(STORAGE_CONVS, JSON.stringify(light));
      } catch {
        // ignore storage quota errors completely
      }
    }
  }, [conversations]);

  // Keep latest refs for the real background automation scheduler
  const automationsRef = useRef(automations);
  automationsRef.current = automations;
  const modelsRef = useRef(models);
  modelsRef.current = models;
  const activeModelRef = useRef(activeModel);
  activeModelRef.current = activeModel;
  const workspaceRef = useRef(workspacePath);
  workspaceRef.current = workspacePath;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const ensureAutomationProject = (item: Pick<AutomationItem, "id" | "name" | "schedule">) => {
    const autoPath = `automation:${item.id}`;
    setProjects((prev) => {
      if (prev.some((p) => p.path === autoPath)) {
        return prev.map((p) =>
          p.path === autoPath ? { ...p, name: item.name, deleted: false } : p
        );
      }
      return [
        ...prev,
        {
          id: `auto_proj_${item.id}`,
          name: item.name,
          path: autoPath,
          description: `Scheduled automation: ${item.schedule}`,
        },
      ];
    });
    return autoPath;
  };

  const executeAutomation = async (item: AutomationItem, slotKey?: string, openInChat = false) => {
    const runId = uid();
    const now = Date.now();
    const autoProjectPath = ensureAutomationProject(item);
    const convId =
      item.runMode === "same_chat" && item.lastRunConvId ? item.lastRunConvId : uid();
    const targetModel =
      modelsRef.current.find((m) => m.id === item.modelId && m.enabled !== false) ??
      activeModelRef.current;

    const userMsg: Message = {
      id: uid(),
      role: "user",
      content: item.prompt,
      created_at: new Date(now).toISOString(),
    };

    // Mark running immediately
    setAutomations((prev) =>
      prev.map((a) =>
        a.id === item.id
          ? {
              ...a,
              lastRun: "Running…",
              lastRunAt: now,
              lastTriggeredSlot: slotKey ?? a.lastTriggeredSlot,
              lastRunConvId: convId,
              runs: [
                { id: runId, at: now, status: "running" as const, summary: "Running…", convId },
                ...(a.runs ?? []).slice(0, 49),
              ],
            }
          : a
      )
    );

    setConversations((prev) => {
      const exists = prev.find((c) => c.id === convId);
      if (exists) {
        return prev.map((c) =>
          c.id === convId
            ? { ...c, messages: [...c.messages, userMsg], updated_at: new Date().toISOString() }
            : c
        );
      }
      return [
        {
          id: convId,
          title: `${item.name}`.slice(0, 42),
          project: item.name,
          projectPath: autoProjectPath,
          messages: [userMsg],
          updated_at: new Date().toISOString(),
        },
        ...prev,
      ];
    });

    if (openInChat) {
      setActiveConvId(convId);
      setView("chat");
    }

    try {
      const toolWorkspace = workspaceRef.current.startsWith("automation:")
        ? "public"
        : workspaceRef.current;
      const reply = await sendTurn({
        model: targetModel,
        workspacePath: toolWorkspace,
        history: [userMsg],
        mode: modeRef.current,
      });
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? { ...c, messages: [...c.messages, reply], updated_at: new Date().toISOString() }
            : c
        )
      );
      const summary = reply.content.replace(/\s+/g, " ").trim().slice(0, 90) || "Completed";
      recordUsageEvent({
        modelId: targetModel.id,
        modelName: targetModel.name,
        inputTokens: estimateTokens(item.prompt),
        outputTokens: estimateTokens(reply.content),
      });
      sendHarnessNotification("automation", `Automation: ${item.name}`, summary);
      setAutomations((prev) =>
        prev.map((a) =>
          a.id === item.id
            ? {
                ...a,
                lastRun: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
                runs: (a.runs ?? []).map((r) =>
                  r.id === runId ? { ...r, status: "ok" as const, summary } : r
                ),
              }
            : a
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAutomations((prev) =>
        prev.map((a) =>
          a.id === item.id
            ? {
                ...a,
                lastRun: "Error",
                runs: (a.runs ?? []).map((r) =>
                  r.id === runId ? { ...r, status: "error" as const, summary: msg.slice(0, 90) } : r
                ),
              }
            : a
        )
      );
    }
  };

  // Real background scheduler: checks every 15s for due daily/weekly/interval automations
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date();
      for (const item of automationsRef.current) {
        const slot = getDueSlotKey(item, now);
        if (slot) {
          void executeAutomation(item, slot, false);
        }
      }
    }, 15_000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROJECTS, JSON.stringify(projects));
    } catch {
      // ignore storage quota errors
    }
  }, [projects]);

  useEffect(() => {
    localStorage.setItem(STORAGE_ORGS, JSON.stringify(orgs));
  }, [orgs]);

  useEffect(() => {
    localStorage.setItem(STORAGE_TEAM_MSGS, JSON.stringify(teamMessages));
  }, [teamMessages]);

  useEffect(() => {
    localStorage.setItem(STORAGE_WORKSPACE, JSON.stringify(workspacePath));
  }, [workspacePath]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PLUGINS, JSON.stringify(installedPlugins));
  }, [installedPlugins]);

  useEffect(() => {
    localStorage.setItem(STORAGE_AUTOMATIONS, JSON.stringify(automations));
  }, [automations]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const maxH = 220;
    const nextH = Math.min(el.scrollHeight, maxH);
    el.style.height = `${nextH}px`;
    el.style.overflowY = el.scrollHeight > maxH ? "auto" : "hidden";
  }, [input]);

  useEffect(() => {
    if (busy) return;
    if (forcedNextRef.current) {
      const forced = forcedNextRef.current;
      forcedNextRef.current = null;
      userStoppedRef.current = false;
      void handleSend(forced.text, forced.images);
      return;
    }
    if (userStoppedRef.current || queuedMessages.length === 0) return;
    const [next, ...rest] = queuedMessages;
    setQueuedMessages(rest);
    void handleSend(next.text, next.images);
  }, [busy, queuedMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConv?.messages.length, busy]);

  const openSettings = (tab: SettingsTab = "general") => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const handleNewChat = (targetPath?: string) => {
    const nextPath =
      typeof targetPath === "string" && targetPath.trim() ? targetPath : "public";
    setWorkspacePath(nextPath);
    const matchProj = projects.find((p) => p.path === nextPath);
    if (matchProj) {
      setExpandedProjects((prev) => ({ ...prev, [matchProj.id]: true }));
    }
    setView("chat");
    setActiveConvId(null);
    setInput("");
    inputRef.current?.focus();
  };

  const handleSend = async (preset?: string, presetImages?: string[]) => {
    if (voice.listening) {
      voice.stop();
      inputBeforeVoiceRef.current = null;
    }
    const rawText = (preset ?? input).trim();
    const images = preset !== undefined ? (presetImages ?? []) : [...attachedImages];
    const filesSnap = preset !== undefined ? [] : [...attachedFiles];
    if (!rawText && images.length === 0 && filesSnap.length === 0) return;

    // Antigravity-style queueing: if a turn is already running, queue it cleanly
    if (busy) {
      userStoppedRef.current = false;
      setQueuedMessages((prev) => [
        ...prev,
        { id: uid(), text: rawText, images: images.length > 0 ? images : undefined },
      ]);
      if (preset === undefined) {
        setInput("");
        setAttachedImages([]);
        setBrokenImages({});
        setAttachedFiles([]);
      }
      return;
    }

    userStoppedRef.current = false;
    setView("chat");

    const userMsg: Message = {
      id: uid(),
      role: "user",
      content: rawText,
      images: images.length > 0 ? images : undefined,
      files: filesSnap.length > 0 ? filesSnap : undefined,
      created_at: new Date().toISOString(),
    };

    let convId = activeConvId;
    let nextHistory: Message[] = [];

    if (!convId) {
      convId = uid();
      const newConv: Conversation = {
        id: convId,
        title: (rawText || filesSnap[0]?.name || "Attachment").slice(0, 40),
        project: projectLabel,
        projectPath: workspacePath,
        messages: [userMsg],
        updated_at: new Date().toISOString(),
      };
      nextHistory = [userMsg];
      setConversations((prev) => [newConv, ...prev]);
      setActiveConvId(convId);
    } else {
      const existing = conversations.find((c) => c.id === convId);
      nextHistory = [...(existing?.messages ?? []), userMsg];
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? { ...c, messages: nextHistory, updated_at: new Date().toISOString() }
            : c
        )
      );
    }

    setInput("");
    setAttachedImages([]);
    setBrokenImages({});
    setAttachedFiles([]);
    setBusy(true);
    setThinkingStatus(`Waiting on ${activeModel.name}…`);
    setThinkingLogs([`[${new Date().toLocaleTimeString([], { hour12: false })}] Sent prompt to ${activeModel.name}`]);

    const streamId = uid();
    const controller = new AbortController();
    abortRef.current = controller;
    let lastPartial = "";
    let liveSteps: Message["tool_steps"] = [];
    const pushStatus = (status: string) => {
      setThinkingStatus(status);
      const ts = new Date().toLocaleTimeString([], { hour12: false });
      setThinkingLogs((prev) =>
        prev[prev.length - 1]?.endsWith(status) ? prev : [...prev.slice(-24), `[${ts}] ${status}`]
      );
    };
    try {
      const activeProj = projects.find((p) => p.path === workspacePath);
      const siblingChats = conversations
        .filter(
          (c) =>
            !c.deleted &&
            !c.archived &&
            c.id !== convId &&
            (c.projectPath ?? "public") === (workspacePath || "public")
        )
        .slice(0, 6)
        .map((c) => `- ${c.title}`);
      const runningBg = bgProcesses.filter((t) => t.running);
      const projectContextBlock = [
        activeProj?.description ? `About "${activeProj.name}": ${activeProj.description}` : "",
        runningBg.length > 0
          ? `Active background processes:\n${runningBg.map((t) => `- [${t.id}] ${t.command}`).join("\n")}`
          : "",
        siblingChats.length > 0
          ? `Other related chats in this project:\n${siblingChats.join("\n")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      const reply = await sendTurn({
        model: activeModel,
        workspacePath,
        projectContext: projectContextBlock || undefined,
        history: nextHistory,
        mode,
        signal: controller.signal,
        onStatus: pushStatus,
        onToolStep: (steps) => {
          liveSteps = steps;
          const latest = steps[steps.length - 1];
          if (latest) {
            pushStatus(
              latest.is_error
                ? `Tool ${latest.name} returned error`
                : `Completed ${latest.name} (${latest.duration_ms}ms)`
            );
            if (!latest.is_error && latest.name.startsWith("browser_")) {
              setInspectorOpen(true);
              if (typeof window !== "undefined" && window.innerWidth < 1024) {
                setSidebarOpen(false);
              }
              void fetch("/api/browser/frame")
                .then((r) => r.json())
                .then((frame) => {
                  if (frame?.ok) {
                    setLiveBrowser({
                      url: frame.url || "",
                      title: frame.title || "",
                      screenshot: frame.screenshot,
                      action: latest.name,
                      updatedAt: Date.now(),
                    });
                  }
                })
                .catch(() => {
                  // ignore frame fetch errors
                });
            }
          }
          const draft: Message = {
            id: streamId,
            role: "assistant",
            content: lastPartial,
            tool_steps: steps,
            created_at: new Date().toISOString(),
          };
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== convId) return c;
              const existingIdx = c.messages.findIndex((m) => m.id === streamId);
              const nextMsgs =
                existingIdx >= 0
                  ? c.messages.map((m) => (m.id === streamId ? draft : m))
                  : [...c.messages, draft];
              return { ...c, messages: nextMsgs, updated_at: new Date().toISOString() };
            })
          );
        },
        onToken: (partial) => {
          lastPartial = partial;
          const draft: Message = {
            id: streamId,
            role: "assistant",
            content: partial,
            tool_steps: liveSteps && liveSteps.length > 0 ? liveSteps : undefined,
            created_at: new Date().toISOString(),
          };
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? { ...c, messages: [...nextHistory, draft], updated_at: new Date().toISOString() }
                : c
            )
          );
        },
      });

      // Parse any <automation_create>{...}</automation_create> tags emitted by the assistant
      let finalContent =
        controller.signal.aborted && lastPartial ? lastPartial : reply.content;
      const createdAutoNotes: string[] = [];
      finalContent = finalContent.replace(
        /<automation_create>\s*([\s\S]*?)\s*<\/automation_create>/gi,
        (_full, rawJson) => {
          try {
            const parsed = JSON.parse(String(rawJson).trim()) as Partial<AutomationItem>;
            const name = String(parsed.name ?? "").trim();
            const prompt = String(parsed.prompt ?? "").trim();
            if (!name || !prompt) return "";
            const freq =
              parsed.frequency === "weekly" || parsed.frequency === "interval"
                ? parsed.frequency
                : "daily";
            const dailyTimes =
              freq === "daily" && Array.isArray(parsed.dailyTimes) && parsed.dailyTimes.length > 0
                ? parsed.dailyTimes.map((t) => String(t).trim()).filter(Boolean)
                : freq === "daily"
                  ? ["09:00"]
                  : undefined;
            const draft: Omit<AutomationItem, "id" | "lastRun" | "runs"> = {
              name,
              prompt,
              enabled: parsed.enabled !== false,
              frequency: freq,
              dailyTimes,
              weeklyDay: freq === "weekly" ? Number(parsed.weeklyDay ?? (Array.isArray(parsed.weeklyDays) ? parsed.weeklyDays[0] : 5)) : undefined,
              weeklyDays:
                freq === "weekly"
                  ? Array.isArray(parsed.weeklyDays) && parsed.weeklyDays.length > 0
                    ? parsed.weeklyDays.map((d) => Number(d)).filter((d) => d >= 0 && d <= 6)
                    : [Number(parsed.weeklyDay ?? 5)]
                  : undefined,
              weeklyTime: freq === "weekly" ? String(parsed.weeklyTime || "17:00") : undefined,
              intervalMinutes:
                freq === "interval" ? Math.max(1, Number(parsed.intervalMinutes ?? 60)) : undefined,
              runMode: parsed.runMode === "same_chat" ? "same_chat" : "new_chat",
              modelId: activeModel.id,
              schedule: "",
            };
            draft.schedule = formatScheduleSummary(draft);
            const item: AutomationItem = {
              id: uid(),
              ...draft,
              lastRun: "Never",
              runs: [],
            };
            setAutomations((prev) => [item, ...prev]);
            ensureAutomationProject(item);
            createdAutoNotes.push(`> Created automation **${item.name}** (${item.schedule}) — live in **Automations**.`);
            return "";
          } catch {
            return "";
          }
        }
      );
      if (createdAutoNotes.length > 0) {
        finalContent = [finalContent.trim(), ...createdAutoNotes].filter(Boolean).join("\n\n");
      }

      const finalReply: Message =
        controller.signal.aborted && lastPartial
          ? { ...reply, id: streamId, content: finalContent }
          : { ...reply, content: finalContent };

      recordUsageEvent({
        modelId: activeModel.id,
        modelName: activeModel.name,
        inputTokens: estimateTokens(nextHistory.map((m) => m.content).join("\n")),
        outputTokens: estimateTokens(finalReply.content),
      });

      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? { ...c, messages: [...nextHistory, finalReply], updated_at: new Date().toISOString() }
            : c
        )
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        const errorMsg: Message = {
          id: uid(),
          role: "assistant",
          content: `Error: ${err instanceof Error ? err.message : String(err)}`,
          created_at: new Date().toISOString(),
        };
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? { ...c, messages: [...nextHistory, errorMsg], updated_at: new Date().toISOString() }
              : c
          )
        );
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (settings.sendKey === "enter" && e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    } else if (
      settings.sendKey === "cmd_enter" &&
      e.key === "Enter" &&
      (e.metaKey || e.ctrlKey)
    ) {
      e.preventDefault();
      void handleSend();
    }
  };

  const activeProjects = projects.filter((p) => !p.deleted);
  const pinnedProjects = activeProjects.filter((p) => p.pinned);
  const deletedProjects = projects.filter((p) => p.deleted);
  const archivedConvs = conversations.filter((c) => c.archived && !c.deleted);
  const deletedConvs = conversations.filter((c) => c.deleted);
  const pinnedConvs = conversations.filter((c) => c.pinned && !c.archived && !c.deleted);
  const visibleConvs = conversations.filter((c) => !c.archived && !c.deleted);

  const archiveConv = (id: string, archived = true) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, archived, pinned: archived ? false : c.pinned } : c))
    );
    if (archived && activeConvId === id) setActiveConvId(null);
    setOpenConvMenuId(null);
  };

  const softDeleteConv = (id: string) => {
    const conv = conversations.find((c) => c.id === id);
    setOpenConvMenuId(null);
    setConfirmAction({
      title: "Move conversation to Bin?",
      message: `Are you sure you want to delete "${conv?.title ?? "this conversation"}"? You can restore it later from Bin.`,
      confirmLabel: "Move to Bin",
      tone: "danger",
      onConfirm: () => {
        setConversations((prev) =>
          prev.map((c) => (c.id === id ? { ...c, deleted: true, pinned: false } : c))
        );
        if (activeConvId === id) setActiveConvId(null);
      },
    });
  };

  const restoreConv = (id: string) => {
    const conv = conversations.find((c) => c.id === id);
    setConfirmAction({
      title: "Restore conversation?",
      message: `Restore "${conv?.title ?? "this conversation"}" back to its project?`,
      confirmLabel: "Restore",
      tone: "accent",
      onConfirm: () => {
        setConversations((prev) =>
          prev.map((c) => (c.id === id ? { ...c, deleted: false, archived: false } : c))
        );
      },
    });
  };

  const deleteConvForever = (id: string) => {
    const conv = conversations.find((c) => c.id === id);
    setConfirmAction({
      title: "Permanently delete conversation?",
      message: `Are you sure you want to permanently delete "${conv?.title ?? "this conversation"}"? This cannot be undone.`,
      confirmLabel: "Delete Forever",
      tone: "danger",
      onConfirm: () => {
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (activeConvId === id) setActiveConvId(null);
      },
    });
  };

  const togglePinConv = (id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c))
    );
    setOpenConvMenuId(null);
  };

  const toggleUnreadConv = (id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, unread: !c.unread } : c))
    );
    setOpenConvMenuId(null);
  };

  const forkConv = (conv: Conversation) => {
    const copy: Conversation = {
      ...conv,
      id: uid(),
      title: `${conv.title} (Fork)`,
      messages: [...conv.messages],
      updated_at: new Date().toISOString(),
      pinned: false,
      archived: false,
      deleted: false,
    };
    setConversations((prev) => [copy, ...prev]);
    setActiveConvId(copy.id);
    setView("chat");
    setOpenConvMenuId(null);
  };

  const togglePinProject = (projId: string) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === projId ? { ...p, pinned: !p.pinned } : p))
    );
    setOpenProjMenuId(null);
  };

  const softDeleteProject = (projId: string) => {
    const target = projects.find((p) => p.id === projId);
    if (!target || target.id === "public") return;
    setOpenProjMenuId(null);
    setConfirmAction({
      title: `Move "${target.name}" to Bin?`,
      message: "Are you sure you want to delete this project? You can restore it later from Bin.",
      confirmLabel: "Move to Bin",
      tone: "danger",
      onConfirm: () => {
        setProjects((prev) =>
          prev.map((p) => (p.id === projId ? { ...p, deleted: true, pinned: false } : p))
        );
        if (workspacePath === target.path) setWorkspacePath("public");
      },
    });
  };

  const restoreProject = (projId: string) => {
    const target = projects.find((p) => p.id === projId);
    setConfirmAction({
      title: `Restore "${target?.name ?? "project"}"?`,
      message: "This project will reappear in your Projects list.",
      confirmLabel: "Restore",
      tone: "accent",
      onConfirm: () => {
        setProjects((prev) =>
          prev.map((p) => (p.id === projId ? { ...p, deleted: false } : p))
        );
      },
    });
  };

  const deleteProjectForever = (projId: string) => {
    const target = projects.find((p) => p.id === projId);
    setConfirmAction({
      title: `Permanently delete "${target?.name ?? "project"}"?`,
      message: "Are you sure you want to permanently delete this project? This cannot be undone.",
      confirmLabel: "Delete Forever",
      tone: "danger",
      onConfirm: () => {
        setProjects((prev) => prev.filter((p) => p.id !== projId));
      },
    });
  };

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-canvas text-ink">
      {/* Mobile backdrop for Left Sidebar drawer */}
      <div
        onClick={() => setSidebarOpen(false)}
        className={`fixed inset-0 z-30 bg-black/35 backdrop-blur-[1px] transition-opacity duration-200 lg:hidden ${
          sidebarOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden="true"
      />

      {/* Left Sidebar (overlay drawer on mobile/tablet, docked on desktop) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] shrink-0 flex-col border-r border-line/80 bg-sidebar px-2.5 pb-2.5 shadow-2xl transition-all duration-300 ease-out lg:static lg:z-auto lg:w-60 lg:max-w-none lg:shadow-none ${
          typeof window !== "undefined" && "__TAURI_INTERNALS__" in window
            ? "pt-9"
            : "pt-2.5"
        } ${
          sidebarOpen
            ? "translate-x-0 opacity-100"
            : "-translate-x-full opacity-0 pointer-events-none lg:-ml-60 lg:translate-x-0"
        }`}
      >
          {typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && (
            <div data-tauri-drag-region className="fixed left-0 top-0 h-9 w-60 lg:absolute lg:w-full" />
          )}
          {/* Primary Action */}
          <button
            type="button"
            onClick={() => handleNewChat()}
            className="flex w-full items-center gap-2 rounded-xl border border-line/80 bg-card/85 px-3 py-2 text-[13px] font-medium text-ink-strong shadow-sm transition hover:bg-card"
          >
            <Plus className="h-4 w-4 text-ink-muted" />
            <span>New Conversation</span>
          </button>

          {/* Top Nav */}
          <nav className="mt-2 space-y-0.5">
            <button
              type="button"
              onClick={() => setView("automations")}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition ${
                view === "automations"
                  ? "bg-hover font-medium text-ink-strong"
                  : "text-ink hover:bg-hover/70"
              }`}
            >
              <Clock className="h-4 w-4 text-ink-muted" />
              <span>Automations</span>
            </button>
            <button
              type="button"
              onClick={() => setView("plugins")}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition ${
                view === "plugins"
                  ? "bg-hover font-medium text-ink-strong"
                  : "text-ink hover:bg-hover/70"
              }`}
            >
              <LayoutGrid className="h-4 w-4 text-ink-muted" />
              <span>Plugins</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setView("library");
                refreshLibrary();
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition ${
                view === "library"
                  ? "bg-hover font-medium text-ink-strong"
                  : "text-ink hover:bg-hover/70"
              }`}
            >
              <Library className="h-4 w-4 text-ink-muted" />
              <span>Library</span>
            </button>
          </nav>

          {/* Scrollable Sections */}
          <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-0.5">
            <section>
              <div className="mb-1 flex items-center justify-between px-2">
                <button
                  type="button"
                  onClick={() => toggleSection("orgs")}
                  className="group/sec flex items-center gap-1 text-[11px] font-medium text-ink-subtle hover:text-ink-strong"
                >
                  <span>Organizations</span>
                  <span className="opacity-0 transition-opacity group-hover/sec:opacity-100">
                    {openSections.orgs ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAddingOrg((v) => !v)}
                  className="rounded p-0.5 text-ink-subtle hover:bg-hover hover:text-ink-strong"
                  aria-label="Add organization"
                  title="Add organization"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              {openSections.orgs && (
              <div className="space-y-0.5">
                {orgs.map((org) => {
                  const isActiveOrg = view === "team" && org.id === activeOrgId;
                  const orgMenuOpen = openOrgMenuId === org.id;
                  return (
                    <div
                      key={org.id}
                      className={`group/org relative flex w-full items-center gap-1 rounded-lg px-2 py-1.5 text-[13px] transition ${
                        isActiveOrg
                          ? "bg-hover font-medium text-ink-strong"
                          : "text-ink hover:bg-hover/70 hover:text-ink-strong"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveOrgId(org.id);
                          if (org.teams[0]) setActiveTeamId(org.id === activeOrgId ? activeTeamId : org.teams[0].id);
                          setView("team");
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        {org.avatar ? (
                          <img
                            src={org.avatar}
                            alt={org.name}
                            className="h-4 w-4 shrink-0 rounded object-cover"
                          />
                        ) : (
                          <Building2 className="h-4 w-4 shrink-0 text-accent" />
                        )}
                        <span className="flex-1 truncate">{org.name}</span>
                      </button>

                      {/* Resting 24x7 indicator (desktop resting only; hidden on mobile so 3-dot is always reachable) */}
                      <div className={orgMenuOpen ? "hidden" : "hidden shrink-0 items-center lg:flex lg:group-hover/org:hidden"}>
                        {org.active === true ? (
                          <span
                            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-500"
                            title="24×7 autonomous mode is ON (using tokens)"
                          >
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
                            24×7
                          </span>
                        ) : (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-line"
                            title="24×7 autonomous mode is OFF"
                          />
                        )}
                      </div>

                      {/* Hover 3-dot button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenOrgMenuId(orgMenuOpen ? null : org.id);
                        }}
                        title="Organization options"
                        aria-label={`Options for ${org.name}`}
                        className={`shrink-0 rounded p-0.5 text-ink-subtle transition hover:bg-card hover:text-ink-strong ${
                          orgMenuOpen ? "inline-flex" : "inline-flex lg:hidden lg:group-hover/org:inline-flex"
                        }`}
                      >
                        <MoreVertical className="h-3.5 w-3.5" />
                      </button>

                      {orgMenuOpen && (
                        <>
                          <div
                            className="fixed inset-0 z-40"
                            onClick={() => setOpenOrgMenuId(null)}
                          />
                          <div className="absolute right-0 top-8 z-50 w-52 rounded-xl border border-line bg-card p-1 shadow-xl">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveOrgId(org.id);
                                if (org.teams[0]) setActiveTeamId(org.teams[0].id);
                                setView("team");
                                setOrgManageSignal((n) => n + 1);
                                setOpenOrgMenuId(null);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                            >
                              <Settings className="h-3.5 w-3.5 text-ink-muted" />
                              Organization Settings
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenOrgMenuId(null);
                                if (org.active === true) {
                                  setOrgs((prev) =>
                                    prev.map((o) => (o.id === org.id ? { ...o, active: false } : o))
                                  );
                                } else {
                                  setConfirmAction({
                                    title: `Turn ON 24×7 for "${org.name}"?`,
                                    message: "The main agent will wake up periodically and consume tokens automatically.",
                                    confirmLabel: "Enable 24×7",
                                    tone: "accent",
                                    onConfirm: () => {
                                      setOrgs((prev) =>
                                        prev.map((o) => (o.id === org.id ? { ...o, active: true } : o))
                                      );
                                    },
                                  });
                                }
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                            >
                              <Clock className="h-3.5 w-3.5 text-ink-muted" />
                              {org.active === true ? "Pause 24×7 Mode" : "Turn ON 24×7 Mode"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(org.name);
                                setOpenOrgMenuId(null);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                            >
                              <Copy className="h-3.5 w-3.5 text-ink-muted" />
                              Copy Org Name
                            </button>
                            {orgs.length > 1 && (
                              <>
                                <div className="my-1 border-t border-line" />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenOrgMenuId(null);
                                    setConfirmAction({
                                      title: `Delete "${org.name}"?`,
                                      message: "Are you sure you want to delete this organization and its teams?",
                                      confirmLabel: "Delete Organization",
                                      tone: "danger",
                                      onConfirm: () => {
                                        setOrgs((prev) => {
                                          const next = prev.filter((o) => o.id !== org.id);
                                          if (activeOrgId === org.id && next[0]) {
                                            setActiveOrgId(next[0].id);
                                          }
                                          return next;
                                        });
                                        if (activeOrgId === org.id) setView("chat");
                                      },
                                    });
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-red-500 hover:bg-hover"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete Organization
                                </button>
                              </>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
              )}
            </section>

            {(pinnedProjects.length > 0 || pinnedConvs.length > 0) && (
              <section>
                <button
                  type="button"
                  onClick={() => toggleSection("pinned")}
                  className="group/sec mb-1 flex w-full items-center gap-1 px-2 text-[11px] font-medium text-ink-subtle hover:text-ink-strong"
                >
                  <Pin className="h-3 w-3 text-ink-subtle" />
                  <span>Pinned</span>
                  <span className="opacity-0 transition-opacity group-hover/sec:opacity-100">
                    {openSections.pinned ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                  </span>
                </button>
                {openSections.pinned && (
                  <div className="space-y-0.5">
                    {pinnedProjects.map((proj) => (
                      <div
                        key={`pin-proj-${proj.id}`}
                        className={`group/pinp flex w-full items-center gap-1 rounded-lg px-2 py-1.5 text-[12.5px] transition ${
                          proj.path === workspacePath
                            ? "bg-hover font-medium text-ink-strong"
                            : "text-ink hover:bg-hover/70"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setWorkspacePath(proj.path);
                            setExpandedProjects((prev) => ({ ...prev, [proj.id]: true }));
                            setView("chat");
                            if (window.innerWidth < 1024) setSidebarOpen(false);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          <Folder className="h-3.5 w-3.5 shrink-0 text-accent" />
                          <span className="truncate">{proj.name}</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePinProject(proj.id);
                          }}
                          title="Unpin project"
                          className="hidden shrink-0 rounded p-0.5 text-ink-subtle hover:bg-card hover:text-ink-strong group-hover/pinp:inline-flex"
                        >
                          <X className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleNewChat(proj.path);
                          }}
                          title={`New conversation in ${proj.name}`}
                          className="hidden shrink-0 rounded p-0.5 text-ink-subtle hover:bg-card hover:text-ink-strong group-hover/pinp:inline-flex"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    {pinnedConvs.map((conv) => (
                      <div
                        key={`pin-conv-${conv.id}`}
                        className={`group/pin flex w-full items-center gap-1 rounded-lg px-2 py-1.5 text-[12.5px] transition ${
                          view === "chat" && conv.id === activeConvId
                            ? "bg-hover font-medium text-ink-strong"
                            : "text-ink hover:bg-hover/70"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setView("chat");
                            setActiveConvId(conv.id);
                            if (window.innerWidth < 1024) setSidebarOpen(false);
                          }}
                          className="min-w-0 flex-1 truncate text-left"
                        >
                          {conv.title}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            archiveConv(conv.id, true);
                          }}
                          title="Archive"
                          className="hidden shrink-0 rounded p-0.5 text-ink-subtle hover:bg-card hover:text-ink-strong group-hover/pin:inline-flex"
                        >
                          <Archive className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePinConv(conv.id);
                          }}
                          title="Unpin"
                          className="hidden shrink-0 rounded p-0.5 text-ink-subtle hover:bg-card hover:text-ink-strong group-hover/pin:inline-flex"
                        >
                          <X className="h-3 w-3" />
                        </button>
                        <span className="shrink-0 text-[10px] text-ink-subtle group-hover/pin:hidden">
                          {relativeTime(conv.updated_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            <section>
              <div className="mb-1 flex items-center justify-between px-2">
                <button
                  type="button"
                  onClick={() => toggleSection("projects")}
                  className="group/sec flex items-center gap-1 text-[11px] font-medium text-ink-subtle hover:text-ink-strong"
                >
                  <span>Projects</span>
                  <span className="opacity-0 transition-opacity group-hover/sec:opacity-100">
                    {openSections.projects ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAddingProject((v) => !v)}
                  className="rounded p-0.5 text-ink-subtle hover:bg-hover hover:text-ink-strong"
                  aria-label="Add project"
                  title="Add project"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              {openSections.projects && (
              <div className="space-y-0.5">
                {activeProjects.map((proj) => {
                  const isPublic =
                    proj.id === "public" || proj.name.toLowerCase() === "public";
                  const knownPaths = new Set(activeProjects.map((p) => p.path));
                  const projConvs = visibleConvs.filter((c) => {
                    const cPath = c.projectPath ?? "public";
                    if (cPath === proj.path) return true;
                    if (isPublic && !knownPaths.has(cPath)) return true;
                    return false;
                  });
                  const expanded = expandedProjects[proj.id] ?? isPublic;
                  const projMenuOpen = openProjMenuId === proj.id;
                  return (
                    <div key={proj.id} className="space-y-0.5">
                      <div
                        className={`group relative flex w-full items-center gap-1 rounded-lg px-1.5 py-1.5 text-[13px] transition ${
                          proj.path === workspacePath
                            ? "bg-hover font-medium text-ink-strong"
                            : "text-ink hover:bg-hover/70 hover:text-ink-strong"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setWorkspacePath(proj.path);
                            setExpandedProjects((prev) => ({
                              ...prev,
                              [proj.id]: !expanded,
                            }));
                          }}
                          title={`${proj.name} (${proj.path})`}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          <Folder className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                          <span className="truncate">{proj.name}</span>
                          {proj.pinned && (
                            <Pin className="h-2.5 w-2.5 shrink-0 text-accent" />
                          )}
                        </button>
                        <div
                          className={`shrink-0 items-center gap-0.5 ${
                            projMenuOpen ? "flex" : "flex opacity-60 group-hover:opacity-100"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenProjMenuId(projMenuOpen ? null : proj.id);
                            }}
                            title="Project options"
                            aria-label={`Project options for ${proj.name}`}
                            className={`rounded p-0.5 text-ink-subtle transition hover:bg-card hover:text-ink-strong ${
                              projMenuOpen ? "opacity-100" : "opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                            }`}
                          >
                            <MoreVertical className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleNewChat(proj.path);
                            }}
                            title={`New conversation in ${proj.name}`}
                            aria-label={`New conversation in ${proj.name}`}
                            className="rounded p-0.5 text-ink-subtle transition hover:bg-card hover:text-ink-strong"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {projMenuOpen && (
                          <>
                            <div
                              className="fixed inset-0 z-40"
                              onClick={() => setOpenProjMenuId(null)}
                            />
                            <div className="absolute right-0 top-8 z-50 w-48 rounded-xl border border-line bg-card p-1 shadow-xl">
                              <button
                                type="button"
                                onClick={() => togglePinProject(proj.id)}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                              >
                                <Pin className="h-3.5 w-3.5 text-ink-muted" />
                                {proj.pinned ? "Unpin Project" : "Pin Project"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(proj.name);
                                  setOpenProjMenuId(null);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                              >
                                <Copy className="h-3.5 w-3.5 text-ink-muted" />
                                Copy Project Name
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingProjectId(proj.id);
                                  setOpenProjMenuId(null);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                              >
                                <Settings className="h-3.5 w-3.5 text-ink-muted" />
                                Project Settings
                              </button>
                              {!isPublic && (
                                <>
                                  <div className="my-1 border-t border-line" />
                                  <button
                                    type="button"
                                    onClick={() => softDeleteProject(proj.id)}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-red-500 hover:bg-hover"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete Project
                                  </button>
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </div>

                      {expanded && (
                        <div className="ml-4 space-y-0.5 border-l border-line/60 pl-2">
                          {projConvs.length === 0 ? (
                            <p className="px-2 py-1 text-[11px] text-ink-subtle">
                              No chats yet
                            </p>
                          ) : (
                            projConvs.map((conv) => {
                              const menuOpen = openConvMenuId === conv.id;
                              return (
                                <div
                                  key={conv.id}
                                  className={`group/conv relative flex w-full items-center gap-1 rounded-lg px-2 py-1.5 text-[12.5px] transition ${
                                    view === "chat" && conv.id === activeConvId
                                      ? "bg-hover font-medium text-ink-strong"
                                      : "text-ink hover:bg-hover/70"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setWorkspacePath(proj.path);
                                      setView("chat");
                                      setActiveConvId(conv.id);
                                      if (conv.unread) toggleUnreadConv(conv.id);
                                      if (window.innerWidth < 1024) setSidebarOpen(false);
                                    }}
                                    className="min-w-0 flex-1 truncate text-left"
                                  >
                                    {conv.title}
                                  </button>

                                  {/* Resting timestamp / unread dot */}
                                  <div
                                    className={`shrink-0 items-center gap-1 ${
                                      menuOpen ? "hidden" : "hidden lg:flex lg:group-hover/conv:hidden"
                                    }`}
                                  >
                                    {conv.unread && (
                                      <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                                    )}
                                    <span className="text-[10px] text-ink-subtle">
                                      {relativeTime(conv.updated_at)}
                                    </span>
                                  </div>

                                  {/* Hover Archive + 3-dot Menu (always visible on mobile) */}
                                  <div
                                    className={`shrink-0 items-center gap-0.5 ${
                                      menuOpen ? "flex" : "flex lg:hidden lg:group-hover/conv:flex"
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        archiveConv(conv.id, true);
                                      }}
                                      title="Archive"
                                      aria-label="Archive conversation"
                                      className="rounded p-0.5 text-ink-subtle hover:bg-card hover:text-ink-strong"
                                    >
                                      <Archive className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenConvMenuId(menuOpen ? null : conv.id);
                                      }}
                                      title="More options"
                                      aria-label="More options"
                                      className="rounded p-0.5 text-ink-subtle hover:bg-card hover:text-ink-strong"
                                    >
                                      <MoreVertical className="h-3.5 w-3.5" />
                                    </button>
                                  </div>

                                  {menuOpen && (
                                    <>
                                      <div
                                        className="fixed inset-0 z-40"
                                        onClick={() => setOpenConvMenuId(null)}
                                      />
                                      <div className="absolute right-0 top-8 z-50 w-48 rounded-xl border border-line bg-card p-1 shadow-xl">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setRenameDraft(conv.title);
                                            setRenamingConvId(conv.id);
                                            setOpenConvMenuId(null);
                                          }}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                                        >
                                          <Pencil className="h-3.5 w-3.5 text-ink-muted" />
                                          Rename
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => togglePinConv(conv.id)}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                                        >
                                          <Pin className="h-3.5 w-3.5 text-ink-muted" />
                                          {conv.pinned ? "Unpin" : "Pin This Conversation"}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            togglePinProject(proj.id);
                                            setOpenConvMenuId(null);
                                          }}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                                        >
                                          <Pin className="h-3.5 w-3.5 text-ink-muted" />
                                          {proj.pinned ? "Unpin Project" : "Pin Entire Project"}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => toggleUnreadConv(conv.id)}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                                        >
                                          <CheckCheck className="h-3.5 w-3.5 text-ink-muted" />
                                          {conv.unread ? "Mark Read" : "Mark Unread"}
                                        </button>
                                        <div className="my-1 border-t border-line" />
                                        <button
                                          type="button"
                                          onClick={() => {
                                            void navigator.clipboard?.writeText(conv.title);
                                            setOpenConvMenuId(null);
                                          }}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                                        >
                                          <Copy className="h-3.5 w-3.5 text-ink-muted" />
                                          Copy Title
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => forkConv(conv)}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                                        >
                                          <GitFork className="h-3.5 w-3.5 text-ink-muted" />
                                          Fork
                                        </button>
                                        <div className="my-1 border-t border-line" />
                                        <button
                                          type="button"
                                          onClick={() => archiveConv(conv.id, true)}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                                        >
                                          <Archive className="h-3.5 w-3.5 text-ink-muted" />
                                          Archive
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => softDeleteConv(conv.id)}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-red-500 hover:bg-hover"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                          Delete
                                        </button>
                                      </div>
                                    </>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              )}
            </section>

            {/* Archived (separate dropdown section below Projects) */}
            {(() => {
              const expanded = Boolean(expandedProjects["__archived__"]);
              return (
                <section>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedProjects((prev) => ({
                        ...prev,
                        __archived__: !expanded,
                      }))
                    }
                    className="group/sec mb-1 flex w-full items-center gap-1 px-2 text-[11px] font-medium text-ink-subtle hover:text-ink-strong"
                  >
                    <Archive className="h-3 w-3 shrink-0" />
                    <span className="text-left">Archived</span>
                    <span className="opacity-0 transition-opacity group-hover/sec:opacity-100">
                      {expanded ? (
                        <ChevronDown className="h-3 w-3 shrink-0" />
                      ) : (
                        <ChevronRight className="h-3 w-3 shrink-0" />
                      )}
                    </span>
                    <span className="flex-1" />
                    {archivedConvs.length > 0 && (
                      <span className="rounded-full border border-line bg-card px-1.5 py-0.5 text-[10px] text-ink-subtle">
                        {archivedConvs.length}
                      </span>
                    )}
                  </button>
                  {expanded && (
                    <div className="space-y-0.5">
                      {archivedConvs.length === 0 ? (
                        <p className="px-2 py-1 text-[11px] text-ink-subtle">
                          No archived chats
                        </p>
                      ) : (
                        archivedConvs.map((c) => (
                          <div
                            key={c.id}
                            className="group/arch flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12.5px] text-ink transition hover:bg-hover/70"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                restoreConv(c.id);
                                setActiveConvId(c.id);
                                setView("chat");
                              }}
                              className="min-w-0 flex-1 truncate text-left"
                            >
                              {c.title}
                            </button>
                            <button
                              type="button"
                              onClick={() => restoreConv(c.id)}
                              title="Restore"
                              className="hidden shrink-0 rounded p-0.5 text-ink-subtle hover:bg-card hover:text-ink-strong group-hover/arch:inline-flex"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => softDeleteConv(c.id)}
                              title="Move to Bin"
                              className="hidden shrink-0 rounded p-0.5 text-ink-subtle hover:bg-card hover:text-red-500 group-hover/arch:inline-flex"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </section>
              );
            })()}

            {/* Bin (separate dropdown section below Archived) */}
            {(() => {
              const expanded = Boolean(expandedProjects["__deleted__"]);
              const totalDeleted = deletedProjects.length + deletedConvs.length;
              return (
                <section>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedProjects((prev) => ({
                        ...prev,
                        __deleted__: !expanded,
                      }))
                    }
                    className="group/sec mb-1 flex w-full items-center gap-1 px-2 text-[11px] font-medium text-ink-subtle hover:text-ink-strong"
                  >
                    <Trash2 className="h-3 w-3 shrink-0" />
                    <span className="text-left">Bin</span>
                    <span className="opacity-0 transition-opacity group-hover/sec:opacity-100">
                      {expanded ? (
                        <ChevronDown className="h-3 w-3 shrink-0" />
                      ) : (
                        <ChevronRight className="h-3 w-3 shrink-0" />
                      )}
                    </span>
                    <span className="flex-1" />
                    {totalDeleted > 0 && (
                      <span className="rounded-full border border-line bg-card px-1.5 py-0.5 text-[10px] text-ink-subtle">
                        {totalDeleted}
                      </span>
                    )}
                  </button>
                  {expanded && (
                    <div className="space-y-0.5">
                      {totalDeleted === 0 ? (
                        <p className="px-2 py-1 text-[11px] text-ink-subtle">
                          Bin is empty
                        </p>
                      ) : (
                        <>
                          {deletedProjects.map((p) => (
                            <div
                              key={p.id}
                              className="group/delp flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] text-ink transition hover:bg-hover/70"
                            >
                              <Folder className="h-3 w-3 shrink-0 text-ink-subtle" />
                              <span className="min-w-0 flex-1 truncate">{p.name}</span>
                              <button
                                type="button"
                                onClick={() => restoreProject(p.id)}
                                title="Restore project"
                                className="hidden shrink-0 rounded p-0.5 text-ink-subtle hover:bg-card hover:text-ink-strong group-hover/delp:inline-flex"
                              >
                                <RotateCcw className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteProjectForever(p.id)}
                                title="Delete forever"
                                className="hidden shrink-0 rounded p-0.5 text-ink-subtle hover:bg-card hover:text-red-500 group-hover/delp:inline-flex"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                          {deletedConvs.map((c) => (
                            <div
                              key={c.id}
                              className="group/delc flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] text-ink transition hover:bg-hover/70"
                            >
                              <span className="min-w-0 flex-1 truncate">{c.title}</span>
                              <button
                                type="button"
                                onClick={() => restoreConv(c.id)}
                                title="Restore chat"
                                className="hidden shrink-0 rounded p-0.5 text-ink-subtle hover:bg-card hover:text-ink-strong group-hover/delc:inline-flex"
                              >
                                <RotateCcw className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteConvForever(c.id)}
                                title="Delete forever"
                                className="hidden shrink-0 rounded p-0.5 text-ink-subtle hover:bg-card hover:text-red-500 group-hover/delc:inline-flex"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => setDeletedModalOpen(true)}
                            className="w-full rounded-lg px-2 py-1 text-left text-[10px] font-medium text-red-500 hover:bg-hover"
                          >
                            Manage / Empty Bin…
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </section>
              );
            })()}
          </div>

          {/* Bottom Settings */}
          <div className="mt-2 border-t border-line/70 pt-2">
            <button
              type="button"
              onClick={() => openSettings("general")}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] text-ink transition hover:bg-hover/70 hover:text-ink-strong"
            >
              <Settings className="h-4 w-4 text-ink-muted" />
              <span>Settings</span>
            </button>
          </div>
      </aside>

      {/* Main Column */}
      <main
        className="relative flex min-w-0 flex-1 flex-col bg-canvas"
        onDragEnter={(e) => {
          if (!e.dataTransfer?.types?.includes("Files")) return;
          e.preventDefault();
          dragCounterRef.current += 1;
          setDragActive(true);
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer?.types?.includes("Files")) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={() => {
          if (dragCounterRef.current <= 0) return;
          dragCounterRef.current -= 1;
          if (dragCounterRef.current === 0) setDragActive(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragCounterRef.current = 0;
          setDragActive(false);
          if (e.dataTransfer?.files?.length || e.dataTransfer?.items?.length) {
            void attachDroppedFiles(e.dataTransfer.files, e.dataTransfer.items);
          }
        }}
      >
        {dragActive && (
          <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center bg-black/30 backdrop-blur-[3px] lg:absolute">
            <div className="flex flex-col items-center gap-2.5 rounded-3xl border-2 border-dashed border-accent bg-card/95 px-10 py-8 text-center shadow-2xl">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                <Upload className="h-6 w-6" />
              </div>
              <div className="text-sm font-semibold text-ink-strong">
                Drop files to attach
              </div>
              <div className="text-xs text-ink-muted">
                Images, code, text, documents, and videos supported
              </div>
            </div>
          </div>
        )}
        {/* Top Bar (native window drag region for macOS, Windows & Linux) */}
        <header
          data-tauri-drag-region
          onMouseDown={(e) => {
            if (e.button !== 0 || e.detail === 2) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest("button, a, input, select, textarea, [role='button']")) return;
            const w = (window as unknown as { __TAURI__?: { window?: { getCurrentWindow?: () => { startDragging?: () => Promise<void> } } } }).__TAURI__?.window?.getCurrentWindow?.();
            if (w?.startDragging) {
              void w.startDragging();
            }
          }}
          onDoubleClick={(e) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest("button, a, input, select, textarea, [role='button']")) return;
            const w = (window as unknown as { __TAURI__?: { window?: { getCurrentWindow?: () => { toggleMaximize?: () => Promise<void> } } } }).__TAURI__?.window?.getCurrentWindow?.();
            if (w?.toggleMaximize) {
              void w.toggleMaximize();
            }
          }}
          className={`flex h-11 shrink-0 select-none items-center justify-between border-b border-line/60 bg-sidebar/50 pr-3 ${
            typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && !sidebarOpen
              ? "pl-[78px]"
              : "pl-3"
          }`}
        >
          <div data-tauri-drag-region className="flex min-w-0 flex-1 items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setSidebarOpen((v) => {
                  const next = !v;
                  if (next && window.innerWidth < 1024) setInspectorOpen(false);
                  return next;
                })
              }
              className="rounded-md p-1.5 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
              aria-label="Toggle sidebar"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setView("chat")}
              className="hidden rounded-md p-1.5 text-ink-subtle transition hover:bg-hover hover:text-ink-strong sm:inline-flex"
              aria-label="Back"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="hidden rounded-md p-1.5 text-ink-subtle transition hover:bg-hover hover:text-ink-strong sm:inline-flex"
              aria-label="Forward"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex rounded-md p-1.5 text-ink-subtle transition hover:bg-hover hover:text-ink-strong"
              title="Search projects, chats & messages (Cmd+K)"
              aria-label="Search"
            >
              <Search className="h-3.5 w-3.5" />
            </button>

            <div data-tauri-drag-region className="ml-2 flex min-w-0 items-center gap-1.5 truncate text-[13px]">
              <span data-tauri-drag-region className="text-ink-muted">{projectLabel}</span>
              <span data-tauri-drag-region className="text-ink-subtle">/</span>
              <span data-tauri-drag-region className="truncate font-medium text-ink-strong">
                {view === "plugins"
                  ? "Plugins"
                  : view === "library"
                    ? "Library"
                    : view === "automations"
                      ? "Automations"
                      : activeConv?.title ?? "Electron AI Harness"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setVaultOpen(true)}
              className="rounded-md p-1.5 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
              title="Credentials Vault (SSH, FTP, API keys, passwords)"
              aria-label="Credentials Vault"
            >
              <KeyRound className="h-4 w-4" />
            </button>
            {view === "chat" && activeConv && (
              <button
                type="button"
                onClick={() => setInChatSearchOpen((v) => !v)}
                className={`rounded-md p-1.5 transition ${
                  inChatSearchOpen
                    ? "bg-accent-soft text-accent"
                    : "text-ink-muted hover:bg-hover hover:text-ink-strong"
                }`}
                title="Find in this chat (Cmd+F)"
                aria-label="Find in this chat"
              >
                <TextSearch className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => openSettings("models")}
              className="rounded-md p-1.5 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
              aria-label="More options"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                setInspectorOpen((v) => {
                  const next = !v;
                  if (next && window.innerWidth < 1024) setSidebarOpen(false);
                  return next;
                })
              }
              className="rounded-md p-1.5 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
              aria-label="Toggle inspector"
            >
              <PanelRight className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Body View */}
        {view === "plugins" ? (
          <PluginsView
            installedIds={installedPlugins}
            onToggleInstall={(id) =>
              setInstalledPlugins((prev) =>
                prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
              )
            }
          />
        ) : view === "library" ? (
          <LibraryView
            items={libraryItems}
            onRefresh={refreshLibrary}
            onPreview={setComposerPreview}
            onAttachToChat={(it) => {
              if (it.kind === "image" && (it.dataUrl || it.url)) {
                setAttachedImages((prev) => [...prev, (it.dataUrl || it.url)!]);
              } else {
                setAttachedFiles((prev) => [
                  ...prev,
                  {
                    id: uid(),
                    name: it.name,
                    kind: it.kind === "image" ? "file" : it.kind,
                    sizeLabel: it.sizeLabel,
                    path: it.path,
                    textContent: it.textContent,
                    dataUrl: it.dataUrl || it.url,
                  },
                ]);
              }
              setView("chat");
            }}
            onOpenConversation={(convId) => {
              setActiveConvId(convId);
              setView("chat");
            }}
          />
        ) : view === "team" ? (
          (() => {
            const currentOrg = orgs.find((o) => o.id === activeOrgId) ?? orgs[0];
            return (
              <TeamView
                organization={currentOrg}
                activeTeamId={activeTeamId}
                messages={teamMessages}
                models={models}
                activeModel={activeModel}
                onSelectModel={setActiveModelId}
                onOpenModels={() => openSettings("models")}
                workspacePath={workspacePath}
                mode={mode}
                canDeleteOrg={orgs.length > 1}
                onSelectTeam={setActiveTeamId}
                openManageSignal={orgManageSignal}
                onUpdateOrg={(updater) =>
                  setOrgs((prev) =>
                    prev.map((o) => (o.id === currentOrg.id ? updater(o) : o))
                  )
                }
                onDeleteOrg={() => {
                  const remaining = orgs.filter((o) => o.id !== currentOrg.id);
                  if (remaining.length === 0) return;
                  setOrgs(remaining);
                  setActiveOrgId(remaining[0].id);
                  setActiveTeamId(remaining[0].teams[0]?.id ?? "");
                }}
                onAddMessage={(msg) => setTeamMessages((prev) => [...prev, msg])}
                onClearMessages={() => setTeamMessages([])}
              />
            );
          })()
        ) : view === "automations" ? (
          <AutomationsView
            automations={automations}
            models={models}
            activeModelId={activeModel.id}
            onToggle={(id) =>
              setAutomations((prev) =>
                prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
              )
            }
            onCreate={(draft) => {
              const created: AutomationItem = {
                id: uid(),
                ...draft,
                enabled: true,
                lastRun: "Never",
                runs: [],
              };
              setAutomations((prev) => [created, ...prev]);
              ensureAutomationProject(created);
            }}
            onUpdate={(id, patch) => {
              setAutomations((prev) =>
                prev.map((a) => (a.id === id ? { ...a, ...patch } : a))
              );
              if (patch.name) {
                const autoPath = `automation:${id}`;
                setProjects((prev) =>
                  prev.map((p) => (p.path === autoPath ? { ...p, name: patch.name! } : p))
                );
              }
            }}
            onRunNow={(item) => {
              void executeAutomation(item, undefined, true);
            }}
            onDelete={(id) =>
              setAutomations((prev) => prev.filter((a) => a.id !== id))
            }
            onOpenConv={(convId) => {
              setActiveConvId(convId);
              setView("chat");
            }}
            onSetupInChat={() => {
              setActiveConvId(null);
              setInput("Help me set up a new recurring automation: ");
              setView("chat");
              inputRef.current?.focus();
            }}
          />
        ) : (
          <>
            {/* Conversation Stream */}
            <div className="flex-1 overflow-y-auto px-6 py-8">
              <div className="mx-auto max-w-3xl space-y-6">
                {!activeConv || activeConv.messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center pt-20 text-center">
                    <div className="mb-4 flex items-center justify-center">
                      <ElectronLogo className="h-12 w-12 shadow-sm" />
                    </div>
                    <h1 className="text-xl font-semibold tracking-tight text-ink-strong">
                      Electron AI Harness
                    </h1>
                    <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ink-muted">
                      Running with{" "}
                      <span className="font-medium text-ink-strong">{activeModel.name}</span>
                      {activeModel.bundled ? " (built-in 300M local model)" : ""}. Swap models
                      anytime.
                    </p>
                  </div>
                ) : (
                  <>
                    {inChatSearchOpen && (() => {
                      const q = inChatQuery.trim().toLowerCase();
                      const matchIds = q
                        ? activeConv.messages
                            .filter((m) => m.content.toLowerCase().includes(q))
                            .map((m) => m.id)
                        : [];
                      const safeIdx =
                        matchIds.length > 0 ? inChatMatchIdx % matchIds.length : 0;
                      const jumpTo = (nextIdx: number) => {
                        if (matchIds.length === 0) return;
                        const wrapped = (nextIdx + matchIds.length) % matchIds.length;
                        setInChatMatchIdx(wrapped);
                        const el = document.getElementById(`msg-${matchIds[wrapped]}`);
                        el?.scrollIntoView({ behavior: "smooth", block: "center" });
                      };
                      return (
                        <div className="sticky top-0 z-20 mb-4 flex items-center gap-2 rounded-xl border border-line bg-card/95 px-3 py-2 shadow-lg backdrop-blur-sm">
                          <TextSearch className="h-4 w-4 shrink-0 text-accent" />
                          <input
                            autoFocus
                            value={inChatQuery}
                            onChange={(e) => {
                              setInChatQuery(e.target.value);
                              setInChatMatchIdx(0);
                              const nextQ = e.target.value.trim().toLowerCase();
                              if (nextQ) {
                                const first = activeConv.messages.find((m) =>
                                  m.content.toLowerCase().includes(nextQ)
                                );
                                if (first) {
                                  document
                                    .getElementById(`msg-${first.id}`)
                                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                                }
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                setInChatSearchOpen(false);
                              } else if (e.key === "Enter") {
                                e.preventDefault();
                                jumpTo(safeIdx + (e.shiftKey ? -1 : 1));
                              }
                            }}
                            placeholder="Find keyword in this chat…"
                            className="min-w-0 flex-1 bg-transparent text-xs text-ink-strong placeholder:text-ink-subtle focus:outline-none"
                          />
                          <span className="shrink-0 font-mono text-[11px] text-ink-subtle">
                            {q
                              ? matchIds.length > 0
                                ? `${safeIdx + 1}/${matchIds.length}`
                                : "0/0"
                              : ""}
                          </span>
                          <button
                            type="button"
                            disabled={matchIds.length === 0}
                            onClick={() => jumpTo(safeIdx - 1)}
                            className="rounded p-1 text-ink-muted hover:bg-hover hover:text-ink-strong disabled:opacity-40"
                            aria-label="Previous match"
                          >
                            <ChevronUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={matchIds.length === 0}
                            onClick={() => jumpTo(safeIdx + 1)}
                            className="rounded p-1 text-ink-muted hover:bg-hover hover:text-ink-strong disabled:opacity-40"
                            aria-label="Next match"
                          >
                            <ChevronDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setInChatSearchOpen(false);
                              setInChatQuery("");
                            }}
                            className="rounded p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                            aria-label="Close in-chat search"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })()}
                    {activeConv.messages.map((msg) => {
                      const q = inChatSearchOpen ? inChatQuery.trim().toLowerCase() : "";
                      const isMatch = q.length > 0 && msg.content.toLowerCase().includes(q);
                      return (
                        <div
                          key={msg.id}
                          id={`msg-${msg.id}`}
                          className={`rounded-2xl transition ${
                            isMatch ? "ring-2 ring-accent/50 bg-accent-soft/20 p-2 -mx-2" : ""
                          }`}
                        >
                          <MessageRow
                            message={msg}
                            showStepsVerbose={settings.conversationSteps === "verbose"}
                            onOpenVault={() => setVaultOpen(true)}
                            onContinue={() => void handleSend("Continue from where you left off.")}
                          />
                        </div>
                      );
                    })}
                    {busy && (
                      <div className="rounded-xl border border-line bg-card/70 px-3 py-2 text-xs">
                        <button
                          type="button"
                          onClick={() => setThinkingOpen((v) => !v)}
                          className="flex w-full items-center justify-between gap-2 text-left text-ink-muted hover:text-ink-strong"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-accent" />
                            <span className="shrink-0 font-medium text-ink-strong">
                              Thinking…
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-ink-subtle">
                              {thinkingSec}s
                            </span>
                            <span className="min-w-0 truncate text-[11px] text-ink-muted">
                              {thinkingStatus}
                            </span>
                          </span>
                          {thinkingOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                          )}
                        </button>
                        {thinkingOpen && (
                          <div className="mt-2 max-h-40 space-y-0.5 overflow-y-auto border-t border-line/70 pt-2 font-mono text-[10.5px] leading-relaxed text-ink-muted">
                            {thinkingLogs.map((line, i) => (
                              <div key={`${i}-${line}`} className="truncate">
                                {line}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
                <div ref={bottomRef} />
              </div>
            </div>

            {/* Minimal Floating Composer */}
            <div className="px-6 pb-5 pt-2">
              {/* Collapsible Background Processes bar (just like Thinking) */}
              {bgProcesses.some((t) => t.running) && (
                <div className="mx-auto mb-2 max-w-3xl overflow-hidden rounded-xl border border-line bg-card/85 text-xs shadow-sm">
                  <button
                    type="button"
                    onClick={() => setBgDrawerOpen((v) => !v)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left transition hover:bg-hover/60"
                  >
                    <span className="flex items-center gap-2 font-medium text-ink-strong">
                      {bgDrawerOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-ink-muted" />
                      )}
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span>
                        Background · {bgProcesses.filter((t) => t.running).length} running
                      </span>
                    </span>
                    <span className="text-[10px] text-ink-subtle">
                      {bgDrawerOpen ? "Hide" : "Show"}
                    </span>
                  </button>
                  {bgDrawerOpen && (
                    <div className="divide-y divide-line/60 border-t border-line/60">
                      {bgProcesses
                        .filter((t) => t.running)
                        .map((proc) => (
                          <div
                            key={proc.id}
                            className="flex items-center justify-between gap-2 px-3 py-1.5"
                          >
                            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-strong" title={proc.command}>
                              {proc.command}
                            </span>
                            <button
                              type="button"
                              onClick={() => void stopBgProcess(proc.id)}
                              className="shrink-0 rounded-md border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[10px] font-medium text-red-400 hover:bg-red-500/20"
                            >
                              Stop
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
              <div className="mx-auto max-w-3xl rounded-2xl border border-line bg-card/95 px-4 pb-2.5 pt-3 shadow-sm">
                {(attachedImages.length > 0 || attachedFiles.length > 0) && (
                  <div className="mb-2 flex flex-wrap gap-2">
                    {attachedFiles.map((f) => {
                      const iconEl =
                        f.kind === "sheet" ? <FileSpreadsheet className="h-4 w-4 text-emerald-500" /> :
                        f.kind === "pdf" ? <FileText className="h-4 w-4 text-red-500" /> :
                        f.kind === "doc" ? <FileText className="h-4 w-4 text-blue-500" /> :
                        f.kind === "video" ? <Film className="h-4 w-4 text-purple-500" /> :
                        f.kind === "audio" ? <Music className="h-4 w-4 text-amber-500" /> :
                        f.kind === "code" ? <FileCode2 className="h-4 w-4 text-sky-500" /> :
                        f.kind === "folder" ? <Folder className="h-4 w-4 text-accent" /> :
                        <FileText className="h-4 w-4 text-ink-muted" />;
                      return (
                        <div
                          key={f.id}
                          className="group relative flex max-w-[200px] items-center gap-2 rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-[11px] shadow-sm"
                          title={f.path || f.name}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (f.kind === "video" && f.dataUrl) {
                                setComposerPreview({ kind: "video", url: f.dataUrl, label: f.name, filename: f.name });
                              } else if (f.kind === "audio" && f.dataUrl) {
                                setComposerPreview({ kind: "audio", url: f.dataUrl, label: f.name, filename: f.name });
                              } else if (f.kind === "pdf" && f.dataUrl) {
                                setComposerPreview({ kind: "pdf", url: f.dataUrl, label: f.name, filename: f.name });
                              } else if (f.textContent) {
                                setComposerPreview({ kind: "text", url: f.dataUrl || "", label: f.name, filename: f.name, textContent: f.textContent });
                              }
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <span className="shrink-0">{iconEl}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium text-ink-strong">{f.name}</span>
                              <span className="block truncate text-[9px] text-ink-subtle">
                                {f.kind === "folder" ? (f.path || "Folder") : f.sizeLabel}
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setAttachedFiles((prev) => prev.filter((x) => x.id !== f.id))}
                            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-ink-subtle hover:bg-hover hover:text-ink-strong"
                            aria-label={`Remove ${f.name}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                    {attachedImages.map((src, idx) => (
                      <div key={idx} className="group relative">
                        <button
                          type="button"
                          onClick={() =>
                            setComposerPreview({
                              kind: "image",
                              url: src,
                              label: `Attachment ${idx + 1}`,
                              filename: `attachment-${idx + 1}.png`,
                            })
                          }
                          className="block overflow-hidden rounded-lg border border-line bg-canvas shadow-sm transition hover:border-accent"
                          title="Click to preview"
                        >
                          {brokenImages[idx] ? (
                            <span className="flex h-16 w-16 flex-col items-center justify-center gap-0.5 px-1 text-[9px] text-ink-muted">
                              <FileText className="h-4 w-4 text-accent" />
                              <span className="max-w-full truncate">Image</span>
                            </span>
                          ) : (
                            <img
                              src={src}
                              alt={`Attachment ${idx + 1}`}
                              onError={() => setBrokenImages((prev) => ({ ...prev, [idx]: true }))}
                              className="h-16 w-16 object-cover"
                            />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setAttachedImages((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-ink-strong text-canvas shadow"
                          aria-label="Remove image"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {queuedMessages.length > 0 && (
                  <div className="mb-2 space-y-1 rounded-xl border border-line bg-sidebar/70 p-2">
                    <div className="flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                      <span>Queued ({queuedMessages.length}) — will send after current turn</span>
                      <button
                        type="button"
                        onClick={() => setQueuedMessages([])}
                        className="font-medium normal-case text-ink-muted hover:text-ink-strong"
                      >
                        Clear all
                      </button>
                    </div>
                    {queuedMessages.map((q, idx) => (
                      <div
                        key={q.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="shrink-0 rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent">
                            #{idx + 1}
                          </span>
                          <span className="truncate text-ink-strong">
                            {q.text || "(screenshot attached)"}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setQueuedMessages((prev) => prev.filter((x) => x.id !== q.id));
                              if (busy) {
                                forcedNextRef.current = q;
                                userStoppedRef.current = false;
                                abortRef.current?.abort();
                                setBusy(false);
                              } else {
                                void handleSend(q.text, q.images);
                              }
                            }}
                            className="rounded-md border border-line bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-accent transition hover:border-accent"
                            title="Stop current response and run this message now"
                          >
                            Run now
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setQueuedMessages((prev) => prev.filter((x) => x.id !== q.id))
                            }
                            className="shrink-0 rounded p-0.5 text-ink-subtle hover:bg-hover hover:text-ink-strong"
                            aria-label="Remove queued message"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {voice.listening && (
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="relative flex h-2.5 w-2.5 shrink-0">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
                      </span>
                      <div className="flex h-4 items-center gap-0.5 shrink-0" aria-hidden="true">
                        {voice.levels.map((lvl, idx) => (
                          <span
                            key={idx}
                            className="w-0.5 rounded-full bg-rose-500 transition-[height] duration-75"
                            style={{ height: `${Math.round(lvl * 16)}px` }}
                          />
                        ))}
                      </div>
                      <span className="shrink-0 font-mono text-[11px] font-medium text-rose-500">
                        {formatVoiceTime(voice.elapsedSec)}
                      </span>
                      <span className="min-w-0 truncate text-xs text-ink-muted">
                        {voice.interimText || "Listening… speak now"}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCancelVoice}
                        className="rounded-lg px-2 py-1 text-[11px] font-medium text-ink-muted transition hover:bg-hover hover:text-ink-strong"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleVoice}
                        className="rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-medium text-white shadow-sm transition hover:bg-rose-600"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
                {voice.error && !voice.listening && (
                  <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-ink-strong">
                    <span>{voice.error}</span>
                    <button
                      type="button"
                      onClick={voice.clearError}
                      className="shrink-0 rounded p-0.5 text-ink-muted hover:text-ink-strong"
                      aria-label="Dismiss voice error"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                {/* Live / Skills & Actions Slash Popup */}
                {slashMenuOpen && (() => {
                  const slashMatch = input.match(/(?:^|\s)\/([^\s]*)$/);
                  const q = (slashMatch?.[1] ?? "").toLowerCase();
                  const quickActions = [
                    { id: "cmd-new", label: "/new", desc: "Start a new conversation", run: () => { setSlashMenuOpen(false); handleNewChat(); } },
                    { id: "cmd-search", label: "/search", desc: "Search all projects, chats & messages", run: () => { setSlashMenuOpen(false); setSearchOpen(true); } },
                    { id: "cmd-plugins", label: "/plugins", desc: "Open MCP Plugins marketplace", run: () => { setSlashMenuOpen(false); setView("plugins"); } },
                    { id: "cmd-library", label: "/library", desc: "Open duplicate-safe file Library", run: () => { setSlashMenuOpen(false); setView("library"); refreshLibrary(); } },
                    { id: "cmd-browser", label: "/browser", desc: "Open live browser preview panel", run: () => { setSlashMenuOpen(false); setInspectorOpen(true); } },
                  ].filter((a) => !q || a.label.toLowerCase().includes(q) || a.desc.toLowerCase().includes(q));
                  const matchingSkills = BUILTIN_SKILLS.filter(
                    (s) =>
                      !q ||
                      s.id.toLowerCase().includes(q) ||
                      s.name.toLowerCase().includes(q) ||
                      s.desc.toLowerCase().includes(q)
                  );
                  if (quickActions.length === 0 && matchingSkills.length === 0) return null;
                  return (
                    <div className="mb-2 max-h-60 overflow-y-auto rounded-xl border border-line bg-card p-1.5 shadow-xl">
                      <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                        <span>Skills & Commands</span>
                        <button type="button" onClick={() => setSlashMenuOpen(false)} className="hover:text-ink-strong">Esc</button>
                      </div>
                      {matchingSkills.map((sk) => (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() => {
                            const replaced = input.replace(/(?:^|\s)\/([^\s]*)$/, (m) =>
                              (m.startsWith(" ") ? " " : "") + `Using skill "${sk.name}" (${sk.id}): `
                            );
                            setInput(replaced.trimStart());
                            setSlashMenuOpen(false);
                            inputRef.current?.focus();
                          }}
                          className="flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-hover"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink-strong">/{sk.id}</div>
                            <div className="truncate text-[10.5px] text-ink-muted">{sk.desc}</div>
                          </div>
                          <span className="shrink-0 rounded border border-line bg-canvas px-1.5 py-0.5 text-[9px] text-ink-subtle">
                            {sk.category}
                          </span>
                        </button>
                      ))}
                      {quickActions.length > 0 && (
                        <div className="mt-1 border-t border-line/70 pt-1">
                          {quickActions.map((act) => (
                            <button
                              key={act.id}
                              type="button"
                              onClick={act.run}
                              className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-hover"
                            >
                              <span className="text-xs font-medium text-accent">{act.label}</span>
                              <span className="truncate text-[10.5px] text-ink-muted">{act.desc}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Live @ Mentions Popup */}
                {mentionMenuOpen && (() => {
                  const mMatch = input.match(/(?:^|\s)@([^\s]*)$/);
                  const q = (mMatch?.[1] ?? "").toLowerCase();
                  const projHits = activeProjects.filter(
                    (p) => !q || p.name.toLowerCase().includes(q)
                  );
                  const agentHits = orgs
                    .flatMap((o) => o.teams.flatMap((t) => t.members))
                    .filter((m) => !q || m.name.toLowerCase().includes(q) || m.role.toLowerCase().includes(q))
                    .slice(0, 6);
                  const insertMention = (label: string) => {
                    const next = input.replace(/(?:^|\s)@([^\s]*)$/, (m) =>
                      (m.startsWith(" ") ? " " : "") + `@${label} `
                    );
                    setInput(next);
                    setMentionMenuOpen(false);
                    inputRef.current?.focus();
                  };
                  return (
                    <div className="mb-2 max-h-56 overflow-y-auto rounded-xl border border-line bg-card p-1.5 shadow-xl">
                      <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                        <span>Mention Project or Agent</span>
                        <button type="button" onClick={() => setMentionMenuOpen(false)} className="hover:text-ink-strong">Esc</button>
                      </div>
                      {projHits.map((p) => (
                        <button
                          key={`mp-${p.id}`}
                          type="button"
                          onClick={() => insertMention(p.path)}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                        >
                          <Folder className="h-3.5 w-3.5 text-accent" />
                          <span className="truncate">{p.name}</span>
                          <span className="ml-auto font-mono text-[10px] text-ink-subtle">{p.path}</span>
                        </button>
                      ))}
                      {agentHits.map((a) => (
                        <button
                          key={`ma-${a.id}`}
                          type="button"
                          onClick={() => insertMention(a.name)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong hover:bg-hover"
                        >
                          <span className="truncate font-medium">@{a.name}</span>
                          <span className="shrink-0 text-[10px] text-ink-subtle">{a.role}</span>
                        </button>
                      ))}
                    </div>
                  );
                })()}

                <input
                  ref={folderAttachInputRef}
                  type="file"
                  className="hidden"
                  {...({ webkitdirectory: "true", directory: "" } as Record<string, string>)}
                  onChange={(e) => {
                    const first = e.target.files?.[0];
                    e.target.value = "";
                    if (!first) return;
                    const rel = (first as unknown as { webkitRelativePath?: string }).webkitRelativePath ?? "";
                    const folderName = rel.split("/")[0] || first.name;
                    setInput((prev) => `${prev ? `${prev} ` : ""}[Folder context: ${folderName}] `);
                    inputRef.current?.focus();
                  }}
                />

                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  onChange={(e) => {
                    const val = e.target.value;
                    setInput(val);
                    setSlashMenuOpen(/(?:^|\s)\/[^\s]*$/.test(val));
                    setMentionMenuOpen(/(?:^|\s)@[^\s]*$/.test(val));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && (slashMenuOpen || mentionMenuOpen)) {
                      e.preventDefault();
                      setSlashMenuOpen(false);
                      setMentionMenuOpen(false);
                      return;
                    }
                    handleKeyDown(e);
                  }}
                  onPaste={(e) => {
                    const items = Array.from(e.clipboardData?.items ?? []);
                    const imgItems = items.filter((it) => it.type.startsWith("image/"));
                    if (imgItems.length === 0) return;
                    e.preventDefault();
                    for (const it of imgItems) {
                      const file = it.getAsFile();
                      if (!file) continue;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === "string") {
                          setAttachedImages((prev) => [...prev, reader.result as string]);
                        }
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                  placeholder="Ask anything, paste a screenshot, @ to mention, / for actions"
                  className="max-h-[220px] min-h-[24px] w-full resize-none bg-transparent text-[14px] leading-relaxed text-ink-strong placeholder:text-ink-subtle focus:outline-none"
                />

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  {/* Left: + attach & model selector */}
                  <div ref={composerLeftMenuRef} className="relative flex items-center gap-1">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="*/*"
                      className="hidden"
                      onChange={(e) => {
                        const files = e.target.files;
                        if (files && files.length > 0) {
                          void attachDroppedFiles(files);
                        }
                        e.target.value = "";
                      }}
                    />

                    <button
                      type="button"
                      onClick={() => {
                        setAttachMenuOpen((v) => !v);
                        setModelMenuOpen(false);
                        setModeMenuOpen(false);
                      }}
                      className="rounded-lg p-1 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
                      title="Add context"
                      aria-label="Add context"
                    >
                      <Plus className="h-4 w-4" />
                    </button>

                    {attachMenuOpen && (
                      <div className="absolute bottom-9 left-0 z-30 w-52 rounded-2xl border border-line bg-card p-1.5 shadow-xl">
                        <div className="px-2.5 py-1.5 text-[11px] font-semibold text-ink-muted">
                          Add Context
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            fileInputRef.current?.click();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-strong transition hover:bg-hover"
                        >
                          <Paperclip className="h-4 w-4 text-ink-muted" />
                          <span>Files</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setAttachMenuOpen(false);
                            const w = window as unknown as {
                              showDirectoryPicker?: () => Promise<{ name: string }>;
                            };
                            if (typeof w.showDirectoryPicker === "function") {
                              try {
                                const dir = await w.showDirectoryPicker();
                                if (dir?.name) {
                                  setInput((prev) => `${prev ? `${prev} ` : ""}[Folder context: ${dir.name}] `);
                                  inputRef.current?.focus();
                                }
                              } catch {
                                // cancelled
                              }
                              return;
                            }
                            folderAttachInputRef.current?.click();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-strong transition hover:bg-hover"
                        >
                          <Folder className="h-4 w-4 text-ink-muted" />
                          <span>Folder</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            setInput((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}@`);
                            setMentionMenuOpen(true);
                            setSlashMenuOpen(false);
                            inputRef.current?.focus();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-strong transition hover:bg-hover"
                        >
                          <AtSign className="h-4 w-4 text-ink-muted" />
                          <span>Mentions</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            setInput((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}/`);
                            setSlashMenuOpen(true);
                            setMentionMenuOpen(false);
                            inputRef.current?.focus();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-strong transition hover:bg-hover"
                        >
                          <SquarePen className="h-4 w-4 text-ink-muted" />
                          <span>Skills & Actions</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            if (window.innerWidth < 1024) setSidebarOpen(false);
                            setInspectorOpen(true);
                            setInput((prev) =>
                              prev.includes("http") ? prev : `${prev ? `${prev} ` : ""}Open in browser: `
                            );
                            inputRef.current?.focus();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-strong transition hover:bg-hover"
                        >
                          <Globe className="h-4 w-4 text-ink-muted" />
                          <span>Browser</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            setVaultOpen(true);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-strong transition hover:bg-hover"
                        >
                          <KeyRound className="h-4 w-4 text-ink-muted" />
                          <span>Credentials Vault</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            setView("plugins");
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-strong transition hover:bg-hover"
                        >
                          <HardDrive className="h-4 w-4 text-ink-muted" />
                          <span>Drive & MCP</span>
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setModelMenuOpen((v) => !v);
                        setModeMenuOpen(false);
                        setAttachMenuOpen(false);
                      }}
                      className="flex min-w-0 max-w-full items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-ink-strong transition hover:bg-hover"
                    >
                      {activeModel.bundled ? (
                        <ElectronLogo className="h-4 w-4 shrink-0" />
                      ) : activeModel.kind === "local_gguf" ? (
                        <Cpu className="h-3.5 w-3.5 shrink-0 text-accent" />
                      ) : (
                        <Globe className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                      )}
                      <span className="truncate whitespace-nowrap">{activeModel.name}</span>
                      {activeModel.bundled && (
                        <span className="hidden truncate whitespace-nowrap font-normal text-ink-muted xl:inline">
                          SFT v23
                        </span>
                      )}
                      <ChevronDown className="h-3 w-3 shrink-0 text-ink-subtle" />
                    </button>

                    {modelMenuOpen && (() => {
                      const q = modelSearch.trim().toLowerCase();
                      const filteredModels = models
                        .filter((m) => m.enabled !== false)
                        .filter((m) => {
                          if (!q) return true;
                          return (
                            m.name.toLowerCase().includes(q) ||
                            m.subtitle.toLowerCase().includes(q) ||
                            (m.model_id ?? "").toLowerCase().includes(q) ||
                            (m.base_url ?? "").toLowerCase().includes(q)
                          );
                        });
                      const groups = groupModelsByProvider(filteredModels);
                      return (
                      <div className="absolute bottom-9 left-0 z-20 flex max-h-96 w-72 flex-col rounded-xl border border-line bg-card p-1.5 shadow-xl">
                        <div className="relative mb-1.5 px-0.5 pt-0.5">
                          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-subtle" />
                          <input
                            autoFocus
                            value={modelSearch}
                            onChange={(e) => setModelSearch(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                setModelMenuOpen(false);
                                setModelSearch("");
                              }
                            }}
                            placeholder="Search models…"
                            className="w-full rounded-lg border border-line bg-canvas py-1.5 pl-8 pr-7 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                          />
                          {modelSearch && (
                            <button
                              type="button"
                              onClick={() => setModelSearch("")}
                              className="absolute right-2 top-2 rounded p-0.5 text-ink-subtle hover:text-ink-strong"
                              aria-label="Clear model search"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                        <div className="max-h-64 overflow-y-auto pr-0.5">
                          {groups.length === 0 ? (
                            <p className="px-2.5 py-4 text-center text-xs text-ink-subtle">
                              No models match "{modelSearch}".
                            </p>
                          ) : groups.map((group, gi) => {
                            const isCollapsed = !q && !!collapsedProviders[group.provider];
                            return (
                            <div
                              key={group.provider}
                              className={gi > 0 ? "mt-1.5 border-t border-line/60 pt-1.5" : ""}
                            >
                              <button
                                type="button"
                                onClick={() => toggleProviderCollapsed(group.provider)}
                                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[10px] font-semibold uppercase tracking-wider text-ink-subtle transition hover:bg-hover hover:text-ink-strong"
                                aria-expanded={!isCollapsed}
                              >
                                <span className="flex min-w-0 items-center gap-1">
                                  {isCollapsed ? (
                                    <ChevronRight className="h-3 w-3 shrink-0" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3 shrink-0" />
                                  )}
                                  <span className="truncate">{group.provider}</span>
                                </span>
                                <span className="shrink-0 rounded bg-canvas px-1.5 py-0.5 text-[9px] font-medium tabular-nums text-ink-muted">
                                  {group.items.length}
                                </span>
                              </button>
                              {!isCollapsed && group.items.map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => {
                                    setActiveModelId(m.id);
                                    setModelMenuOpen(false);
                                    setModelSearch("");
                                  }}
                                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                                    m.id === activeModel.id
                                      ? "bg-accent-soft text-ink-strong"
                                      : "text-ink hover:bg-hover"
                                  }`}
                                >
                                  {m.bundled ? (
                                    <ElectronLogo className="h-4 w-4 shrink-0" />
                                  ) : m.kind === "local_gguf" ? (
                                    <Cpu className="h-3.5 w-3.5 shrink-0 text-accent" />
                                  ) : (
                                    <Globe className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                                  )}
                                  <div className="min-w-0">
                                    <div className="truncate text-xs font-medium text-ink-strong">
                                      {m.name}
                                    </div>
                                    <div className="truncate text-[10px] text-ink-muted">
                                      {m.subtitle}
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                            );
                          })}
                        </div>
                        <div className="my-1 border-t border-line" />
                        <button
                          type="button"
                          onClick={() => {
                            setModelMenuOpen(false);
                            setModelSearch("");
                            openSettings("models");
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-accent transition hover:bg-hover"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add or manage models
                        </button>
                      </div>
                      );
                    })()}
                  </div>

                  {/* Right: Mode selector, mic, circular send button */}
                  <div ref={composerRightMenuRef} className="relative flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setModeMenuOpen((v) => !v);
                        setModelMenuOpen(false);
                      }}
                      className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-ink-muted transition hover:bg-hover hover:text-ink-strong"
                    >
                      <Shield className="h-3.5 w-3.5" />
                      <span className="capitalize">{mode}</span>
                      <ChevronDown className="h-3 w-3 text-ink-subtle" />
                    </button>

                    {modeMenuOpen && (
                      <div className="absolute bottom-9 right-16 z-20 w-32 rounded-xl border border-line bg-card p-1 shadow-xl">
                        {(["turbo", "agent", "chat"] as AgentMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              setMode(m);
                              setModeMenuOpen(false);
                            }}
                            className={`flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs capitalize transition ${
                              m === mode
                                ? "bg-accent-soft font-medium text-ink-strong"
                                : "text-ink hover:bg-hover"
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleToggleVoice}
                      className={`relative rounded-lg p-1.5 transition ${
                        voice.listening
                          ? "bg-rose-500/15 text-rose-500 ring-1 ring-rose-500/40 hover:bg-rose-500/25"
                          : "text-ink-muted hover:bg-hover hover:text-ink-strong"
                      }`}
                      title={voice.listening ? "Stop voice input" : "Voice input (click to speak)"}
                      aria-label={voice.listening ? "Stop voice input" : "Start voice input"}
                      aria-pressed={voice.listening}
                    >
                      {voice.listening ? (
                        <MicOff className="h-4 w-4" />
                      ) : (
                        <Mic className="h-4 w-4" />
                      )}
                    </button>

                    {busy && (
                      <button
                        type="button"
                        onClick={() => {
                          userStoppedRef.current = true;
                          abortRef.current?.abort();
                          setBusy(false);
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-card text-ink-strong shadow-sm transition hover:border-red-500/50 hover:text-red-500"
                        title="Stop current response"
                        aria-label="Stop"
                      >
                        <Square className="h-3 w-3 fill-current" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSend()}
                      disabled={!input.trim() && attachedImages.length === 0 && attachedFiles.length === 0}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-fg shadow-sm transition hover:opacity-90 disabled:opacity-45"
                      title={busy ? "Queue message to send next" : "Send"}
                      aria-label={busy ? "Queue message" : "Send"}
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {/* Right Side Panel (overlay drawer on mobile/tablet, docked resizable on desktop) */}
      <div
        onClick={() => setInspectorOpen(false)}
        className={`fixed inset-0 z-30 bg-black/35 backdrop-blur-[1px] transition-opacity duration-200 lg:hidden ${
          inspectorOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden="true"
      />
      <RightPanel
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        activeModel={activeModel}
        workspacePath={workspacePath}
        installedPluginsCount={installedPlugins.length}
        mode={mode}
        onOpenPlugins={() => setView("plugins")}
        liveBrowser={liveBrowser}
        onLiveBrowserUpdate={setLiveBrowser}
        onInsertIntoChat={(text) => {
          setInput((prev) => `${prev ? `${prev}\n` : ""}${text}`);
          setView("chat");
          inputRef.current?.focus();
        }}
        onAttachScreenshot={(dataUrl) => {
          setAttachedImages((prev) => [...prev, dataUrl]);
          setView("chat");
          inputRef.current?.focus();
        }}
      />

      {editingProjectId && (() => {
        const target = projects.find((p) => p.id === editingProjectId);
        if (!target) return null;
        return (
          <ProjectSettingsModal
            project={target}
            installedPluginsCount={installedPlugins.length}
            onClose={() => setEditingProjectId(null)}
            onSave={(patch) => {
              setProjects((prev) =>
                prev.map((p) => (p.id === target.id ? { ...p, ...patch } : p))
              );
              if (workspacePath === target.path) setWorkspacePath(patch.path);
              if (patch.path !== target.path) {
                setConversations((prev) =>
                  prev.map((c) =>
                    c.projectPath === target.path ? { ...c, projectPath: patch.path } : c
                  )
                );
              }
            }}
          />
        );
      })()}

      {searchOpen && (() => {
        const q = searchQuery.trim().toLowerCase();
        const projMatches =
          searchScope === "all" || searchScope === "projects"
            ? activeProjects.filter(
                (p) =>
                  !q ||
                  p.name.toLowerCase().includes(q) ||
                  p.path.toLowerCase().includes(q)
              )
            : [];
        const chatMatches =
          searchScope === "all" || searchScope === "chats"
            ? visibleConvs.filter(
                (c) => !q || c.title.toLowerCase().includes(q)
              )
            : [];
        const msgMatches: Array<{
          conv: Conversation;
          role: string;
          snippet: string;
          matchIdx: number;
        }> = [];
        if (q && (searchScope === "all" || searchScope === "messages")) {
          for (const c of visibleConvs) {
            for (const m of c.messages) {
              const lower = m.content.toLowerCase();
              const idx = lower.indexOf(q);
              if (idx !== -1) {
                const start = Math.max(0, idx - 36);
                const end = Math.min(m.content.length, idx + q.length + 54);
                const raw = m.content.slice(start, end).replace(/\s+/g, " ");
                msgMatches.push({
                  conv: c,
                  role: m.role === "user" ? "You" : "Assistant",
                  snippet: `${start > 0 ? "…" : ""}${raw}${end < m.content.length ? "…" : ""}`,
                  matchIdx: msgMatches.length,
                });
                if (msgMatches.length >= 25) break;
              }
            }
            if (msgMatches.length >= 25) break;
          }
        }
        const total = projMatches.length + chatMatches.length + msgMatches.length;

        return (
          <div
            className="fixed inset-0 z-[80] flex items-start justify-center bg-black/45 p-3 pt-[10vh] backdrop-blur-[2px]"
            onClick={() => setSearchOpen(false)}
          >
            <div
              className="flex max-h-[75vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
                <Search className="h-4 w-4 shrink-0 text-ink-muted" />
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setSearchOpen(false);
                  }}
                  placeholder="Search projects, chats, or keywords inside messages…"
                  className="min-w-0 flex-1 bg-transparent text-sm text-ink-strong placeholder:text-ink-subtle focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="rounded p-1 text-ink-subtle hover:bg-hover hover:text-ink-strong"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 border-b border-line/70 px-4 py-2">
                {(["all", "projects", "chats", "messages"] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setSearchScope(sc)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium capitalize transition ${
                      searchScope === sc
                        ? "bg-accent-soft text-accent"
                        : "text-ink-muted hover:bg-hover hover:text-ink-strong"
                    }`}
                  >
                    {sc}
                  </button>
                ))}
                <span className="ml-auto text-[10px] text-ink-subtle">
                  {total} {total === 1 ? "result" : "results"}
                </span>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-3">
                {total === 0 ? (
                  <p className="py-8 text-center text-xs text-ink-subtle">
                    {q
                      ? `No matches for "${searchQuery}".`
                      : "Type a keyword to search projects, chats, and message contents."}
                  </p>
                ) : (
                  <>
                    {projMatches.length > 0 && (
                      <div className="space-y-1">
                        <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                          Projects ({projMatches.length})
                        </div>
                        {projMatches.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setWorkspacePath(p.path);
                              setExpandedProjects((prev) => ({ ...prev, [p.id]: true }));
                              setView("chat");
                              setSearchOpen(false);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-hover"
                          >
                            <Folder className="h-4 w-4 shrink-0 text-accent" />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-ink-strong">
                                {p.name}
                              </div>
                              <div className="truncate font-mono text-[10px] text-ink-subtle">
                                {p.path}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {chatMatches.length > 0 && (
                      <div className="space-y-1">
                        <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                          Conversations ({chatMatches.length})
                        </div>
                        {chatMatches.slice(0, 12).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setWorkspacePath(c.projectPath ?? "public");
                              setActiveConvId(c.id);
                              setView("chat");
                              setSearchOpen(false);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition hover:bg-hover"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-medium text-ink-strong">
                                {c.title}
                              </div>
                              <div className="truncate text-[10px] text-ink-subtle">
                                {c.projectPath ?? "public"} · {c.messages.length} msgs
                              </div>
                            </div>
                            <span className="shrink-0 text-[10px] text-ink-subtle">
                              {relativeTime(c.updated_at)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {msgMatches.length > 0 && (
                      <div className="space-y-1">
                        <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                          In Messages ({msgMatches.length})
                        </div>
                        {msgMatches.map((hit) => (
                          <button
                            key={`${hit.conv.id}-${hit.matchIdx}`}
                            type="button"
                            onClick={() => {
                              setWorkspacePath(hit.conv.projectPath ?? "public");
                              setActiveConvId(hit.conv.id);
                              setView("chat");
                              setSearchOpen(false);
                            }}
                            className="flex w-full flex-col gap-0.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-hover"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="truncate font-semibold text-ink-strong">
                                {hit.conv.title}
                              </span>
                              <span className="shrink-0 text-[10px] text-ink-subtle">
                                {hit.role}
                              </span>
                            </div>
                            <div className="line-clamp-2 text-[11px] text-ink-muted">
                              {hit.snippet}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {confirmAction && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={() => setConfirmAction(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-line bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-base font-semibold text-ink-strong">{confirmAction.title}</h4>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              {confirmAction.message}
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong hover:bg-hover"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = confirmAction.onConfirm;
                  setConfirmAction(null);
                  fn();
                }}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium text-white shadow-sm transition ${
                  confirmAction.tone === "danger"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-accent hover:opacity-90"
                }`}
              >
                {confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {renamingConvId && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setRenamingConvId(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const nextTitle = renameDraft.trim();
              if (nextTitle) {
                setConversations((prev) =>
                  prev.map((c) => (c.id === renamingConvId ? { ...c, title: nextTitle } : c))
                );
              }
              setRenamingConvId(null);
            }}
            className="w-full max-w-sm space-y-3 rounded-2xl border border-line bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-base font-semibold text-ink-strong">Rename Conversation</h4>
            <input
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingConvId(null)}
                className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong hover:bg-hover"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {archiveModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setArchiveModalOpen(false)}
        >
          <div
            className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-strong">
                <Archive className="h-4 w-4 text-accent" />
                Archived Conversations ({archivedConvs.length})
              </div>
              <button
                type="button"
                onClick={() => setArchiveModalOpen(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-5">
              {archivedConvs.length === 0 ? (
                <p className="py-8 text-center text-xs text-ink-subtle">
                  No archived conversations yet.
                </p>
              ) : (
                archivedConvs.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-3.5 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        restoreConv(c.id);
                        setActiveConvId(c.id);
                        setView("chat");
                        setArchiveModalOpen(false);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-xs font-semibold text-ink-strong">
                        {c.title}
                      </div>
                      <div className="text-[10px] text-ink-subtle">
                        {c.projectPath ?? "public"} · {relativeTime(c.updated_at)}
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => restoreConv(c.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-card px-2.5 py-1 text-[11px] font-medium text-ink-strong hover:border-accent"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => softDeleteConv(c.id)}
                        className="rounded-lg p-1.5 text-ink-subtle hover:bg-hover hover:text-red-500"
                        title="Move to Deleted"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {deletedModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setDeletedModalOpen(false)}
        >
          <div
            className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-strong">
                <Trash2 className="h-4 w-4 text-red-500" />
                Deleted ({deletedProjects.length + deletedConvs.length})
              </div>
              <div className="flex items-center gap-2">
                {deletedProjects.length + deletedConvs.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        title: "Empty Bin?",
                        message: `Are you sure you want to permanently delete all ${deletedProjects.length + deletedConvs.length} items in Bin? This cannot be undone.`,
                        confirmLabel: "Empty Bin",
                        tone: "danger",
                        onConfirm: () => {
                          setProjects((prev) => prev.filter((p) => !p.deleted));
                          setConversations((prev) => prev.filter((c) => !c.deleted));
                        },
                      })
                    }
                    className="rounded-lg border border-line bg-canvas px-2.5 py-1 text-[11px] font-medium text-red-500 hover:border-red-500/50"
                  >
                    Empty Bin
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDeletedModalOpen(false)}
                  className="rounded-lg p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {deletedProjects.length === 0 && deletedConvs.length === 0 ? (
                <p className="py-8 text-center text-xs text-ink-subtle">
                  Trash is empty. Deleted projects and chats appear here.
                </p>
              ) : (
                <>
                  {deletedProjects.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                        Deleted Projects ({deletedProjects.length})
                      </div>
                      {deletedProjects.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-ink-strong">
                              {p.name}
                            </div>
                            <div className="truncate font-mono text-[10px] text-ink-subtle">
                              {p.path}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => restoreProject(p.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-line bg-card px-2.5 py-1 text-[11px] font-medium text-ink-strong hover:border-accent"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteProjectForever(p.id)}
                              className="rounded-lg px-2 py-1 text-[11px] font-medium text-red-500 hover:bg-hover"
                            >
                              Delete Forever
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {deletedConvs.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                        Deleted Conversations ({deletedConvs.length})
                      </div>
                      {deletedConvs.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-ink-strong">
                              {c.title}
                            </div>
                            <div className="text-[10px] text-ink-subtle">
                              {c.projectPath ?? "public"} · {relativeTime(c.updated_at)}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => restoreConv(c.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-line bg-card px-2.5 py-1 text-[11px] font-medium text-ink-strong hover:border-accent"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteConvForever(c.id)}
                              className="rounded-lg px-2 py-1 text-[11px] font-medium text-red-500 hover:bg-hover"
                            >
                              Delete Forever
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {addingProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setAddingProject(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const p = newProjectPath.trim() || ".";
              const n = newProjectName.trim() || projectNameFromPath(p);
              const item: ProjectItem = { id: uid(), name: n, path: p };
              setProjects((prev) => [...prev, item]);
              setWorkspacePath(item.path);
              setNewProjectName("");
              setNewProjectPath("");
              setAddingProject(false);
            }}
            className="w-full max-w-md space-y-3 rounded-2xl border border-line bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-base font-semibold text-ink-strong">Add Project</h4>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Link a workspace folder to keep conversations and files organized.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddingProject(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-strong">
                  Project Name
                </label>
                <input
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="e.g. My App"
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  autoFocus
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-strong">
                  Project Folder
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePickProjectFolder()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink-strong transition hover:border-accent hover:text-accent"
                  >
                    <Folder className="h-3.5 w-3.5" />
                    <span>Browse Folder…</span>
                  </button>
                  <input
                    readOnly
                    value={newProjectPath}
                    placeholder="No folder selected"
                    onClick={() => void handlePickProjectFolder()}
                    className="min-w-0 flex-1 cursor-pointer rounded-lg border border-line bg-canvas/60 px-3 py-2 font-mono text-xs text-ink-strong placeholder:text-ink-subtle focus:outline-none"
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAddingProject(false)}
                className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong hover:bg-hover"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg shadow-sm transition hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Project
              </button>
            </div>
          </form>
        </div>
      )}

      <CredentialsVaultModal
        open={vaultOpen}
        projectPath={workspacePath || "public"}
        projectLabel={projects.find((p) => p.path === workspacePath)?.name ?? projectLabel}
        onClose={() => setVaultOpen(false)}
        onInsertReference={(refText) => {
          setInput((prev) => `${prev ? `${prev} ` : ""}${refText} `);
          setView("chat");
          inputRef.current?.focus();
        }}
      />
      <MediaPreviewModal item={composerPreview} onClose={() => setComposerPreview(null)} />
      {addingOrg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setAddingOrg(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <div className="flex items-center gap-2 text-sm font-bold text-ink-strong">
                <Building2 className="h-4 w-4 text-accent" />
                Create Organization
              </div>
              <button
                type="button"
                onClick={() => setAddingOrg(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const n = newOrgName.trim();
                  if (!n) return;
                  createOrgFromPresets(n, ["executive"]);
                }}
                className="space-y-2.5"
              >
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-ink-muted">Custom Organization</span>
                  <input
                    value={newOrgName}
                    onChange={(e) => setNewOrgName(e.target.value)}
                    placeholder="e.g. Acme Labs"
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                    autoFocus
                  />
                </label>
                <button
                  type="submit"
                  disabled={!newOrgName.trim()}
                  className="w-full rounded-lg bg-accent px-3 py-2 text-xs font-medium text-accent-fg transition hover:opacity-90 disabled:opacity-45"
                >
                  Create Custom Organization
                </button>
              </form>

              <div className="space-y-2 border-t border-line pt-4">
                <div className="text-[11px] font-semibold text-ink-muted">Or start from a Preset</div>
                <div className="grid max-h-60 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
                  {[
                    { name: "SEO Agency", desc: "Executive · SEO · Marketing", presets: ["executive", "seo", "marketing"] },
                    { name: "Marketing Agency", desc: "Executive · Marketing · SEO", presets: ["executive", "marketing", "seo"] },
                    { name: "Startup HQ", desc: "Executive · Tech Team · Marketing", presets: ["executive", "tech", "marketing"] },
                    { name: "AI Agency", desc: "Executive · Tech · SEO · Marketing", presets: ["executive", "tech", "seo", "marketing"] },
                    { name: "Tech Studio", desc: "Executive · Tech Team", presets: ["executive", "tech"] },
                    { name: "Content Studio", desc: "SEO · Marketing", presets: ["seo", "marketing"] },
                    { name: "SaaS Product", desc: "Executive · Tech · Marketing · SEO", presets: ["executive", "tech", "marketing", "seo"] },
                    { name: "E-Commerce Brand", desc: "Executive · Marketing · SEO", presets: ["executive", "marketing", "seo"] },
                  ].map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => createOrgFromPresets(newOrgName.trim() || p.name, p.presets)}
                      className="flex flex-col items-start rounded-xl border border-line bg-canvas px-3 py-2 text-left transition hover:border-accent"
                    >
                      <span className="text-xs font-semibold text-ink-strong">{p.name}</span>
                      <span className="text-[10px] text-ink-muted">{p.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        settings={settings}
        models={models}
        activeModelId={activeModel.id}
        workspacePath={workspacePath}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
        onSelectModel={setActiveModelId}
        onAddModel={(m) => setModels((prev) => [...prev, m])}
        onRemoveModel={(id) => {
          setModels((prev) => prev.filter((m) => m.id !== id));
          if (activeModelId === id) setActiveModelId(BUNDLED_MODEL.id);
        }}
        onRemoveModels={(ids) => {
          const removeSet = new Set(ids);
          setModels((prev) => prev.filter((m) => !removeSet.has(m.id)));
          if (removeSet.has(activeModelId)) setActiveModelId(BUNDLED_MODEL.id);
        }}
        onToggleModel={(id) => {
          setModels((prev) => {
            const next = prev.map((m) =>
              m.id === id ? { ...m, enabled: m.enabled === false } : m
            );
            const toggled = next.find((m) => m.id === id);
            if (toggled && toggled.enabled === false && activeModelId === id) {
              const fallback = next.find((m) => m.enabled !== false);
              if (fallback) setActiveModelId(fallback.id);
            }
            return next;
          });
        }}
        onWorkspaceChange={setWorkspacePath}
        onOpenOnboarding={() => {
          setSettingsOpen(false);
          setOnboardingOpen(true);
        }}
      />

      <OnboardingModal
        open={onboardingOpen}
        onComplete={finishOnboarding}
        onOpenPermissions={() => openSettings("permissions")}
      />
    </div>
  );
}
