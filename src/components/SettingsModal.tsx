import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bell,
  Briefcase,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Globe,
  KeyRound,
  Keyboard,
  Mic,
  Monitor,
  Moon,
  Plus,
  Search,
  Settings,
  Shield,
  Sun,
  Terminal,
  Trash2,
  Wrench,
  X,
  FolderOpen,
  Palette,
} from "lucide-react";
import {
  DEFAULT_TOOL_PERMISSIONS,
  THEME_PRESETS,
  type AppSettings,
  type ModelProfile,
  type ToolPermissions,
  type ProviderKind,
  type ThemeMode,
} from "../types";
import { resolveApiBaseUrl, uid } from "../bridge";
import { ElectronLogo } from "./ElectronLogo";
import { getOsGuide } from "./OnboardingModal";
import {
  loadNotificationPrefs,
  saveNotificationPrefs,
  sendHarnessNotification,
  type NotificationPrefs,
} from "../notifications";
import {
  DEFAULT_SHORTCUTS,
  eventToCombo,
  formatShortcutCombo,
  isMacPlatform,
  loadShortcuts,
  saveShortcuts,
  type ShortcutDef,
} from "../shortcuts";
import {
  loadVoicePrefs,
  saveVoicePrefs,
  speakPreview,
  type VoicePrefs,
} from "../voicePrefs";
import {
  loadBrowserPrefs,
  saveBrowserPrefs,
  type BrowserPrefs,
} from "../browserPrefs";
import {
  clearUsageEvents,
  formatTokens,
  loadUsageEvents,
  type UsageEvent,
} from "../usage";

export type SettingsTab =
  | "general"
  | "appearance"
  | "voice"
  | "shortcuts"
  | "notifications"
  | "providers"
  | "models"
  | "usage"
  | "permissions"
  | "browser"
  | "environments";

const PROVIDER_DEFS = [
  {
    id: "openai",
    name: "OpenAI (ChatGPT)",
    description: "GPT-5, GPT-4.1, GPT-4o, o3 & o4-mini",
    baseUrl: "https://api.openai.com/v1",
    placeholder: "sk-...",
    authType: "api_key" as const,
    authLabel: "OpenAI API Key",
  },
  {
    id: "anthropic",
    name: "Anthropic (Claude)",
    description: "Claude Opus, Sonnet & Haiku via OpenAI-compat API",
    baseUrl: "https://api.anthropic.com/v1",
    placeholder: "sk-ant-...",
    authType: "api_key" as const,
    authLabel: "Anthropic API Key",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    description: "Gemini Flash & Pro via OpenAI-compat API",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    placeholder: "AIza...",
    authType: "api_key" as const,
    authLabel: "Gemini API Key",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    description: "Unified gateway to 200+ free & paid models",
    baseUrl: "https://openrouter.ai/api/v1",
    placeholder: "sk-or-...",
    authType: "api_key" as const,
    authLabel: "OpenRouter API Key",
  },
  {
    id: "groq",
    name: "Groq",
    description: "Ultra-fast free & paid Llama, Qwen & GPT-OSS",
    baseUrl: "https://api.groq.com/openai/v1",
    placeholder: "gsk_...",
    authType: "api_key" as const,
    authLabel: "Groq API Key",
  },
  {
    id: "xai",
    name: "xAI (Grok)",
    description: "Grok reasoning & coding models",
    baseUrl: "https://api.x.ai/v1",
    placeholder: "xai-...",
    authType: "api_key" as const,
    authLabel: "xAI API Key",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    description: "DeepSeek Chat & Reasoner (V3 / R1)",
    baseUrl: "https://api.deepseek.com/v1",
    placeholder: "sk-...",
    authType: "api_key" as const,
    authLabel: "DeepSeek API Key",
  },
  {
    id: "mistral",
    name: "Mistral",
    description: "Mistral Large, Small & Codestral",
    baseUrl: "https://api.mistral.ai/v1",
    placeholder: "API key",
    authType: "api_key" as const,
    authLabel: "Mistral API Key",
  },
  {
    id: "together",
    name: "Together AI",
    description: "Open-weight Llama, Qwen & DeepSeek hosting",
    baseUrl: "https://api.together.xyz/v1",
    placeholder: "API key",
    authType: "api_key" as const,
    authLabel: "Together API Key",
  },
  {
    id: "fireworks",
    name: "Fireworks AI",
    description: "Low-latency open models & function calling",
    baseUrl: "https://api.fireworks.ai/inference/v1",
    placeholder: "fw_...",
    authType: "api_key" as const,
    authLabel: "Fireworks API Key",
  },
  {
    id: "perplexity",
    name: "Perplexity",
    description: "Sonar web-grounded search & reasoning models",
    baseUrl: "https://api.perplexity.ai",
    placeholder: "pplx-...",
    authType: "api_key" as const,
    authLabel: "Perplexity API Key",
  },
  {
    id: "opencode",
    name: "OpenCode Zen",
    description: "Requires OpenCode Go for external API apps",
    baseUrl: "https://opencode.ai/zen/v1",
    placeholder: "oc_sk_...",
    authType: "api_key" as const,
    authLabel: "OpenCode API Key",
  },
  {
    id: "ollama",
    name: "Ollama (Local)",
    description: "Run open models offline on your machine",
    baseUrl: "http://localhost:11434/v1",
    placeholder: "No key required",
    authType: "local" as const,
    authLabel: "Local Server URL",
  },
  {
    id: "lmstudio",
    name: "LM Studio (Local)",
    description: "Run local GGUF models via LM Studio server",
    baseUrl: "http://localhost:1234/v1",
    placeholder: "No key required",
    authType: "local" as const,
    authLabel: "Local Server URL",
  },
] as const;

type ProviderDef = (typeof PROVIDER_DEFS)[number];

const STORAGE_PROVIDER_KEYS = "eai_harness_provider_keys_v1";
const STORAGE_CONNECTED_PROVIDERS = "eai_harness_connected_providers_v1";
const STORAGE_PROVIDER_LOAD_MODES = "eai_harness_provider_load_modes_v1";

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  settings: AppSettings;
  models: ModelProfile[];
  activeModelId: string;
  workspacePath: string;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSelectModel: (id: string) => void;
  onAddModel: (model: ModelProfile) => void;
  onRemoveModel: (id: string) => void;
  onRemoveModels?: (ids: string[]) => void;
  onToggleModel: (id: string) => void;
  onWorkspaceChange: (path: string) => void;
  onOpenOnboarding?: () => void;
}

const NAV_GROUPS: Array<{
  label: string;
  items: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    label: "PREFERENCES",
    items: [
      { id: "general", label: "General", icon: Settings },
      { id: "appearance", label: "Appearance", icon: Palette },
      { id: "voice", label: "Voice", icon: Mic },
      { id: "shortcuts", label: "Keyboard Shortcuts", icon: Keyboard },
      { id: "notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "AGENT",
    items: [
      { id: "providers", label: "Providers", icon: KeyRound },
      { id: "models", label: "Models", icon: Cpu },
      { id: "usage", label: "Usage", icon: Activity },
      { id: "permissions", label: "Permissions", icon: Shield },
      { id: "browser", label: "Browser", icon: Globe },
    ],
  },
  {
    label: "SYSTEM",
    items: [{ id: "environments", label: "Environments", icon: Terminal }],
  },
];

function Toggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
        checked ? "bg-accent" : "bg-line"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-card shadow transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: React.ReactNode }>;
  onChange: (val: T) => void;
}) {
  return (
    <div className="inline-flex rounded-xl border border-line bg-canvas p-0.5">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`rounded-lg px-2.5 py-1 text-xs transition ${
            value === opt.value
              ? "bg-card font-medium text-ink-strong shadow-sm"
              : "text-ink-muted hover:text-ink-strong"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = "general",
  settings,
  models,
  activeModelId,
  workspacePath,
  onClose,
  onUpdateSettings,
  onSelectModel,
  onAddModel,
  onRemoveModel,
  onRemoveModels,
  onToggleModel,
  onWorkspaceChange,
  onOpenOnboarding,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() => loadNotificationPrefs());
  const [notifTestStatus, setNotifTestStatus] = useState<string>("");
  const [shortcuts, setShortcuts] = useState<ShortcutDef[]>(() => loadShortcuts());
  const [shortcutQuery, setShortcutQuery] = useState<string>("");
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [voicePrefs, setVoicePrefs] = useState<VoicePrefs>(() => loadVoicePrefs());
  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [browserPrefs, setBrowserPrefs] = useState<BrowserPrefs>(() => loadBrowserPrefs());
  const [editingBrowserRules, setEditingBrowserRules] = useState(false);
  const [browserClearedToast, setBrowserClearedToast] = useState(false);
  const [usageEvents, setUsageEvents] = useState<UsageEvent[]>(() => loadUsageEvents());
  const [usageRange, setUsageRange] = useState<"today" | "7d" | "30d" | "all">("7d");
  const [usageModelFilter, setUsageModelFilter] = useState<string>("all");

  useEffect(() => {
    if (tab === "usage") setUsageEvents(loadUsageEvents());
  }, [tab]);

  // Environments state (Remote Control, Network Secrets, Env Vars)
  const [rcEnabled, setRcEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem("eai_harness_rc_enabled_v1") === "1";
    } catch {
      return false;
    }
  });
  const [rcDeviceName, setRcDeviceName] = useState<string>(() => {
    try {
      return localStorage.getItem("eai_harness_rc_device_v1") || "my-macbook-electron";
    } catch {
      return "my-macbook-electron";
    }
  });
  const [rcCopied, setRcCopied] = useState(false);
  const [netSecrets, setNetSecrets] = useState<Array<{ id: string; host: string; key: string; value: string }>>(() => {
    try {
      return JSON.parse(localStorage.getItem("eai_harness_env_secrets_v1") || "[]");
    } catch {
      return [];
    }
  });
  const [envVars, setEnvVars] = useState<Array<{ id: string; name: string; value: string }>>(() => {
    try {
      return JSON.parse(localStorage.getItem("eai_harness_env_vars_v1") || "[]");
    } catch {
      return [];
    }
  });
  const saveNetSecrets = (next: Array<{ id: string; host: string; key: string; value: string }>) => {
    setNetSecrets(next);
    try { localStorage.setItem("eai_harness_env_secrets_v1", JSON.stringify(next)); } catch {}
  };
  const saveEnvVars = (next: Array<{ id: string; name: string; value: string }>) => {
    setEnvVars(next);
    try { localStorage.setItem("eai_harness_env_vars_v1", JSON.stringify(next)); } catch {}
  };

  const updateBrowserPref = (patch: Partial<BrowserPrefs>) => {
    setBrowserPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveBrowserPrefs(next);
      return next;
    });
  };

  const updateVoicePref = (patch: Partial<VoicePrefs>) => {
    setVoicePrefs((prev) => {
      const next = { ...prev, ...patch };
      saveVoicePrefs(next);
      return next;
    });
  };

  useEffect(() => {
    if (tab !== "voice") return;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const load = () => setSystemVoices(window.speechSynthesis.getVoices());
      load();
      window.speechSynthesis.onvoiceschanged = load;
    }
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.enumerateDevices) {
      void navigator.mediaDevices
        .enumerateDevices()
        .then((devs) => setMicDevices(devs.filter((d) => d.kind === "audioinput")))
        .catch(() => {});
    }
  }, [tab]);

  const updateShortcut = (id: string, combo: string) => {
    setShortcuts((prev) => {
      const next = prev.map((s) => (s.id === id ? { ...s, combo } : s));
      saveShortcuts(next);
      return next;
    });
    setRecordingId(null);
  };

  const updateNotifPref = (patch: Partial<NotificationPrefs>) => {
    setNotifPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveNotificationPrefs(next);
      return next;
    });
  };
  const [mobileSubpageOpen, setMobileSubpageOpen] = useState(false);
  const [query, setQuery] = useState("");

  // Add model form
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProviderKind>("open_ai_compat");
  const [modelPath, setModelPath] = useState("models/");
  const [baseUrl, setBaseUrl] = useState("http://localhost:11434/v1");
  const [modelId, setModelId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [fetchingFree, setFetchingFree] = useState(false);
  const [fetchStatus, setFetchStatus] = useState<string | null>(null);
  const [addModelModalOpen, setAddModelModalOpen] = useState(false);
  const [providerKeys, setProviderKeys] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_PROVIDER_KEYS);
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });
  const [providerStatus, setProviderStatus] = useState<Record<string, string>>({});
  const [loadingProvider, setLoadingProvider] = useState<string | null>(null);
  const [confirmDeleteProvider, setConfirmDeleteProvider] = useState<ProviderDef | null>(null);
  const [connectedProviders, setConnectedProviders] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_CONNECTED_PROVIDERS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
      const savedKeys = JSON.parse(localStorage.getItem(STORAGE_PROVIDER_KEYS) || "{}");
      return Object.keys(savedKeys).filter((k) => String(savedKeys[k] ?? "").trim().length > 0);
    } catch {
      return [];
    }
  });
  const [providerLoadModes, setProviderLoadModes] = useState<
    Record<string, "free" | "top" | "all">
  >(() => {
    try {
      const raw = localStorage.getItem(STORAGE_PROVIDER_LOAD_MODES);
      return raw ? (JSON.parse(raw) as Record<string, "free" | "top" | "all">) : {};
    } catch {
      return {};
    }
  });
  const persistProviderLoadMode = (providerId: string, mode: "free" | "top" | "all") => {
    setProviderLoadModes((prev) => {
      const next = { ...prev, [providerId]: mode };
      try {
        localStorage.setItem(STORAGE_PROVIDER_LOAD_MODES, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [modalProviderId, setModalProviderId] = useState<string | null>(null);
  const [draftKey, setDraftKey] = useState("");
  const [draftBaseUrl, setDraftBaseUrl] = useState("");
  const [draftCustomName, setDraftCustomName] = useState("");
  const [editingExistingProvider, setEditingExistingProvider] = useState(false);

  const persistConnectedProviders = (next: string[]) => {
    setConnectedProviders(next);
    try {
      localStorage.setItem(STORAGE_CONNECTED_PROVIDERS, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const openAddProviderModal = () => {
    setModalProviderId(null);
    setDraftKey("");
    setDraftBaseUrl("");
    setDraftCustomName("");
    setEditingExistingProvider(false);
    setProviderModalOpen(true);
  };

  const openEditProviderModal = (prov: ProviderDef) => {
    setModalProviderId(prov.id);
    setDraftKey(providerKeys[prov.id] ?? "");
    setDraftBaseUrl(providerKeys[`${prov.id}__url`] ?? prov.baseUrl);
    setDraftCustomName(prov.name);
    setEditingExistingProvider(true);
    setProviderModalOpen(true);
  };

  const getModelsForProvider = (prov: ProviderDef): ModelProfile[] => {
    const effectiveBase = (
      (prov.authType === "local" && providerKeys[`${prov.id}__url`]) ||
      prov.baseUrl
    )
      .trim()
      .replace(/\/+$/, "")
      .toLowerCase();
    let effectiveHost = "";
    try {
      effectiveHost = new URL(effectiveBase).host.toLowerCase();
    } catch {
      effectiveHost = "";
    }
    return models.filter((m) => {
      if (m.bundled || m.kind === "local_gguf") return false;
      const mUrl = (m.base_url ?? "").trim().replace(/\/+$/, "").toLowerCase();
      if (!mUrl) return false;
      if (mUrl === effectiveBase || mUrl.startsWith(effectiveBase)) return true;
      if (effectiveHost) {
        try {
          if (new URL(mUrl).host.toLowerCase() === effectiveHost) return true;
        } catch {
          // ignore invalid url
        }
      }
      return false;
    });
  };

  const removeConnectedProvider = (prov: ProviderDef) => {
    const matchingIds = getModelsForProvider(prov).map((m) => m.id);
    if (matchingIds.length > 0) {
      if (onRemoveModels) {
        onRemoveModels(matchingIds);
      } else {
        matchingIds.forEach((mid) => onRemoveModel(mid));
      }
    }
    updateProviderKey(prov.id, "");
    if (prov.authType === "local") {
      updateProviderKey(`${prov.id}__url`, "");
    }
    persistConnectedProviders(connectedProviders.filter((x) => x !== prov.id));
    setProviderStatus((prev) => {
      const next = { ...prev };
      delete next[prov.id];
      return next;
    });
    setConfirmDeleteProvider(null);
  };

  const updateProviderKey = (id: string, value: string) => {
    setProviderKeys((prev) => {
      const next = { ...prev, [id]: value };
      try {
        localStorage.setItem(STORAGE_PROVIDER_KEYS, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    if (id === "gemini") onUpdateSettings({ geminiApiKey: value });
  };

  const saveProviderFromModal = async (andLoadFree: boolean) => {
    if (!modalProviderId) return;
    if (modalProviderId === "custom") {
      const cleanUrl = draftBaseUrl.trim().replace(/\/+$/, "");
      if (!cleanUrl) return;
      const newId = uid();
      onAddModel({
        id: newId,
        name: draftCustomName.trim() || cleanUrl.replace(/^https?:\/\//, "").split("/")[0],
        subtitle: "Custom OpenAI-compat",
        kind: "open_ai_compat",
        base_url: cleanUrl,
        model_id: "default",
        api_key: draftKey.trim() || undefined,
        bundled: false,
        context_length: 32768,
      });
      setProviderModalOpen(false);
      return;
    }

    const prov = PROVIDER_DEFS.find((p) => p.id === modalProviderId);
    if (!prov) return;

    const cleanKey = draftKey.trim();
    if (prov.authType === "api_key" && !cleanKey) return;

    if (prov.authType === "local" && draftBaseUrl.trim()) {
      updateProviderKey(`${prov.id}__url`, draftBaseUrl.trim().replace(/\/+$/, ""));
    }
    if (prov.authType === "api_key") {
      updateProviderKey(prov.id, cleanKey);
    }

    if (!connectedProviders.includes(prov.id)) {
      persistConnectedProviders([...connectedProviders, prov.id]);
    }
    setProviderModalOpen(false);

    if (andLoadFree) {
      await handleLoadProviderModels(prov, "free", cleanKey);
    }
  };

  const handleLoadProviderModels = async (
    prov: ProviderDef,
    loadMode: "free" | "top" | "all",
    overrideKey?: string
  ) => {
    const key = (overrideKey ?? providerKeys[prov.id] ?? "").trim();
    const effectiveBase =
      prov.authType === "local" && providerKeys[`${prov.id}__url`]
        ? providerKeys[`${prov.id}__url`].trim().replace(/\/+$/, "")
        : prov.baseUrl;
    setLoadingProvider(prov.id);
    persistProviderLoadMode(prov.id, loadMode);
    setProviderStatus((prev) => ({ ...prev, [prov.id]: "Fetching…" }));
    try {
      const headers: Record<string, string> = {};
      if (key) headers.Authorization = `Bearer ${key}`;
      const res = await fetch(`${resolveApiBaseUrl(effectiveBase)}/models`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const rawList: Array<{ id?: string; name?: string; pricing?: { prompt?: string } }> =
        Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];

      const NON_CHAT_PATTERN =
        /(tts|embedding|embed|imagen|veo|aqa|whisper|audio|lyria|music|speech|transcribe|moderation|rerank|bge|clip|robotics|computer-use|native-audio|image-generation)/i;

      const chatList = rawList.filter((m) => {
        const id = (m.id ?? "").toLowerCase();
        return id && !NON_CHAT_PATTERN.test(id);
      });

      const scoreModel = (id: string) => {
        const s = id.toLowerCase().replace(/^models\//, "");
        if (prov.id === "gemini") {
          if (s === "gemini-2.5-flash") return 100;
          if (s === "gemini-2.5-pro") return 95;
          if (s === "gemini-2.5-flash-lite") return 92;
          if (s === "gemini-2.0-flash") return 90;
          if (s.startsWith("gemini-2.5-flash")) return 85;
          if (s.startsWith("gemini-2.5-pro")) return 82;
          if (s.startsWith("gemini-2.0-flash")) return 78;
          if (s.startsWith("gemini-1.5-flash")) return 70;
          if (s.startsWith("gemini-1.5-pro")) return 65;
          if (s.includes("flash")) return 55;
          if (s.includes("pro")) return 50;
          return 10;
        }
        if (s.includes("llama-3.3-70b")) return 95;
        if (s.includes("gpt-4o")) return 92;
        if (s.includes("claude")) return 90;
        if (s.includes("deepseek")) return 85;
        if (s.includes("flash")) return 80;
        if (s.includes("70b") || s.includes("32b")) return 70;
        return 10;
      };

      const rawSorted = [...rawList]
        .filter((m) => (m.id ?? "").trim().length > 0)
        .sort((a, b) => scoreModel(b.id ?? "") - scoreModel(a.id ?? ""));

      const sortedChat = [...chatList].sort(
        (a, b) => scoreModel(b.id ?? "") - scoreModel(a.id ?? "")
      );

      let finalList = sortedChat;
      if (loadMode === "free") {
        const picked = sortedChat.filter((m) => {
          const id = (m.id ?? "").toLowerCase();
          return (
            id.includes("free") ||
            id === "big-pickle" ||
            String(m.pricing?.prompt ?? "") === "0" ||
            (prov.id === "gemini" && /^models\/gemini-(2\.5|2\.0|1\.5)-(flash|pro)/.test(id))
          );
        });
        finalList = (picked.length > 0 ? picked : sortedChat).slice(0, 12);
      } else if (loadMode === "top") {
        finalList = sortedChat.slice(0, 12);
      } else {
        finalList = rawSorted;
      }
      const existing = new Set(models.map((m) => `${m.base_url}::${m.model_id}`));
      let added = 0;
      let firstId: string | null = null;

      for (const m of finalList) {
        const rawMid = (m.id ?? "").trim();
        const mid = prov.id === "gemini" ? rawMid.replace(/^models\//, "") : rawMid;
        if (!mid || existing.has(`${effectiveBase}::${mid}`)) continue;
        const newId = uid();
        const displayName = (m.name || mid).trim().replace(/^models\//, "");
        onAddModel({
          id: newId,
          name: displayName,
          subtitle: `${loadMode === "free" ? "Free · " : ""}${prov.name}`,
          kind: "open_ai_compat",
          base_url: effectiveBase,
          model_id: mid,
          api_key: key || undefined,
          bundled: false,
          context_length: 32768,
        });
        if (!firstId) firstId = newId;
        added++;
      }
      if (firstId) onSelectModel(firstId);
      setProviderStatus((prev) => ({
        ...prev,
        [prov.id]:
          added > 0
            ? `Added ${added} model${added === 1 ? "" : "s"} (${rawList.length} available).`
            : `Already synced (${rawList.length} available).`,
      }));
    } catch (err) {
      setProviderStatus((prev) => ({
        ...prev,
        [prov.id]: `Error: ${err instanceof Error ? err.message : String(err)}`,
      }));
    } finally {
      setLoadingProvider(null);
    }
  };

  React.useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return NAV_GROUPS;
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((i) => i.label.toLowerCase().includes(q)),
    })).filter((g) => g.items.length > 0);
  }, [query]);

  if (!open) return null;

  const handleAddModel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const newModel: ModelProfile = {
      id: uid(),
      name: name.trim(),
      subtitle:
        kind === "local_gguf"
          ? "Local GGUF · llama.cpp"
          : `OpenAI-compat · ${baseUrl.replace(/^https?:\/\//, "").split("/")[0]}`,
      kind,
      model_path: kind === "local_gguf" ? modelPath.trim() : undefined,
      base_url: baseUrl.trim() || undefined,
      model_id: modelId.trim() || name.trim(),
      api_key: apiKey.trim() || undefined,
      bundled: false,
      context_length: kind === "local_gguf" ? 8192 : 32768,
    };
    onAddModel(newModel);
    onSelectModel(newModel.id);
    setName("");
    setModelId("");
    setApiKey("");
    setAddModelModalOpen(false);
  };

  const handleLoadFreeModels = async () => {
    const cleanBase = baseUrl.trim().replace(/\/+$/, "");
    if (!cleanBase) {
      setFetchStatus("Enter a Base URL first (e.g. https://opencode.ai/zen/v1).");
      return;
    }
    setFetchingFree(true);
    setFetchStatus(null);
    try {
      const headers: Record<string, string> = {};
      if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;
      const res = await fetch(`${resolveApiBaseUrl(cleanBase)}/models`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const rawList: Array<{ id?: string; name?: string; pricing?: { prompt?: string } }> =
        Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];

      const freeList = rawList.filter((m) => {
        const id = (m.id ?? "").toLowerCase();
        return (
          id.includes("free") ||
          id === "big-pickle" ||
          String(m.pricing?.prompt ?? "") === "0"
        );
      });

      const host = cleanBase.replace(/^https?:\/\//, "").split("/")[0];
      const existingIds = new Set(models.map((m) => `${m.base_url}::${m.model_id}`));
      let added = 0;
      let firstAddedId: string | null = null;

      for (const m of freeList) {
        const mid = (m.id ?? "").trim();
        if (!mid) continue;
        if (existingIds.has(`${cleanBase}::${mid}`)) continue;
        const newId = uid();
        const profile: ModelProfile = {
          id: newId,
          name: (m.name || mid).trim(),
          subtitle: `Free · ${host}`,
          kind: "open_ai_compat",
          base_url: cleanBase,
          model_id: mid,
          api_key: apiKey.trim() || undefined,
          bundled: false,
          context_length: 32768,
        };
        onAddModel(profile);
        if (!firstAddedId) firstAddedId = newId;
        added++;
      }

      if (firstAddedId) onSelectModel(firstAddedId);
      setFetchStatus(
        added > 0
          ? `Added ${added} free model${added === 1 ? "" : "s"} from ${host}!`
          : freeList.length > 0
            ? `All ${freeList.length} free models from ${host} are already added.`
            : `Found ${rawList.length} models on ${host}, none tagged free.`
      );
    } catch (err) {
      setFetchStatus(
        `Failed to fetch models: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setFetchingFree(false);
    }
  };

  const applyPresetTheme = (presetId: string) => {
    const preset = THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onUpdateSettings({
      presetId: preset.id,
      themeMode: preset.mode,
      customBg: "",
      customFg: "",
      customAccent: "",
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-2 sm:p-4 backdrop-blur-[2px]"
      onClick={() => {
        setMobileSubpageOpen(false);
        onClose();
      }}
    >
      <div
        className="flex h-[88vh] w-full max-w-4xl overflow-hidden rounded-2xl border border-line bg-canvas shadow-2xl md:h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left Settings Sidebar (full-page menu on mobile when no subpage open) */}
        <aside
          className={`${
            mobileSubpageOpen ? "hidden md:flex" : "flex"
          } w-full shrink-0 flex-col border-r border-line bg-sidebar p-3 md:w-60`}
        >
          <div className="mb-3 flex items-center justify-between md:hidden">
            <h2 className="px-1 text-base font-semibold text-ink-strong">Settings</h2>
            <button
              type="button"
              onClick={() => {
                setMobileSubpageOpen(false);
                onClose();
              }}
              className="rounded-full border border-line bg-card p-1.5 text-ink-muted transition hover:text-ink-strong"
              aria-label="Close settings"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-subtle" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search settings"
              className="w-full rounded-xl border border-line bg-canvas/80 py-1.5 pl-8 pr-2.5 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto pr-1">
            {filteredGroups.map((group) => (
              <div key={group.label}>
                <div className="mb-1 px-2 text-[10px] font-semibold tracking-wider text-ink-subtle">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setTab(item.id);
                          setMobileSubpageOpen(true);
                        }}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2.5 text-left text-[13.5px] transition md:px-2 md:py-1.5 md:text-[13px] ${
                          active
                            ? "bg-hover font-medium text-ink-strong"
                            : "text-ink hover:bg-hover/60"
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0 text-ink-muted md:h-3.5 md:w-3.5" />
                        <span className="flex-1 truncate">{item.label}</span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-ink-subtle md:hidden" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-2 flex items-center gap-2.5 border-t border-line px-1 pt-3">
            <ElectronLogo className="h-7 w-7 shrink-0" />
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-ink-strong">Electron AI</div>
              <div className="truncate text-[11px] text-ink-subtle">Open Source · Local</div>
            </div>
          </div>
        </aside>

        {/* Right Content (full-page subpage on mobile after tapping a setting) */}
        <div
          className={`${
            mobileSubpageOpen ? "flex" : "hidden md:flex"
          } min-w-0 flex-1 flex-col bg-canvas`}
        >
          <div className="flex items-start justify-between px-4 pt-4 pb-2 md:px-8 md:pt-6">
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => setMobileSubpageOpen(false)}
                className="mb-2 inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-medium text-accent transition hover:bg-hover md:hidden"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Settings</span>
              </button>
              <h2 className="text-xl font-semibold text-ink-strong capitalize">
                {tab === "shortcuts" ? "Keyboard Shortcuts" : tab}
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                {tab === "general" &&
                  "Configure your interface layout, chat input, application behavior, and workspace defaults."}
                {tab === "appearance" &&
                  "Configure the agent's visual theme and display preferences."}
                {tab === "models" &&
                  "Configure model selection, local GGUF weights, and API keys."}
                {tab === "permissions" &&
                  "Control how Electron AI Harness runs commands and edits files."}
                {tab === "environments" &&
                  "Configure remote control, network secrets, environment variables, and runtime settings."}
                {tab === "notifications" && "Manage your notification preferences."}
                {tab === "voice" && "Configure voice mode and speech dictation preferences."}
                {tab === "browser" && "Configure built-in browser, link opening, and browser subagent preferences."}
                {tab === "shortcuts" &&
                  `Keyboard shortcuts for quick navigation and control (${isMacPlatform() ? "macOS ⌘" : "Windows / Linux Ctrl"}).`}
                {tab === "usage" && "Track your token usage, requests, and active models by date."}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-line bg-card p-1.5 text-ink-muted transition hover:text-ink-strong"
              aria-label="Close settings"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-6 overflow-y-auto px-8 pb-8 pt-4">
            {tab === "general" && (
              <>
                <section>
                  <h3 className="mb-2.5 text-xs font-semibold text-ink-strong">Interface Layout</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ layout: "knowledge" })}
                      className={`rounded-xl border p-4 text-left transition ${
                        settings.layout === "knowledge"
                          ? "border-accent bg-accent-soft"
                          : "border-line bg-card/60 hover:bg-card"
                      }`}
                    >
                      <Briefcase className="mb-2 h-4 w-4 text-ink-strong" />
                      <div className="text-sm font-medium text-ink-strong">Knowledge Work</div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        Simplified interface for research, writing, and everyday tasks.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ layout: "engineering" })}
                      className={`rounded-xl border p-4 text-left transition ${
                        settings.layout === "engineering"
                          ? "border-accent bg-accent-soft"
                          : "border-line bg-card/60 hover:bg-card"
                      }`}
                    >
                      <Wrench className="mb-2 h-4 w-4 text-accent" />
                      <div className="text-sm font-medium text-ink-strong">
                        Software Engineering
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        Full interface for coding, developer tools, and managing agents.
                      </p>
                    </button>
                  </div>
                </section>

                <section>
                  <h3 className="mb-2.5 text-xs font-semibold text-ink-strong">Input Box</h3>
                  <div className="divide-y divide-line rounded-xl border border-line bg-card/60">
                    <div className="flex items-center justify-between px-4 py-3">
                      <div>
                        <div className="text-sm font-medium text-ink-strong">Queued messages</div>
                        <div className="text-xs text-ink-muted">
                          Configure when follow-up messages are sent.
                        </div>
                      </div>
                      <Segmented
                        value={settings.queueMode}
                        onChange={(v) => onUpdateSettings({ queueMode: v })}
                        options={[
                          { value: "queue", label: "Queue" },
                          { value: "immediate", label: "Send Immediately" },
                        ]}
                      />
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <div>
                        <div className="text-sm font-medium text-ink-strong">Send message</div>
                        <div className="text-xs text-ink-muted">
                          Choose which key sends a message in the chat composer.
                        </div>
                      </div>
                      <Segmented
                        value={settings.sendKey}
                        onChange={(v) => onUpdateSettings({ sendKey: v })}
                        options={[
                          { value: "enter", label: "Enter" },
                          { value: "cmd_enter", label: "Cmd+Enter" },
                        ]}
                      />
                    </div>
                  </div>
                </section>

                <section>
                  <h3 className="mb-2.5 text-xs font-semibold text-ink-strong">Application</h3>
                  <div className="divide-y divide-line rounded-xl border border-line bg-card/60">
                    <div className="flex items-center justify-between px-4 py-3">
                      <div>
                        <div className="text-sm font-medium text-ink-strong">Prevent sleep</div>
                        <div className="text-xs text-ink-muted">
                          Keep the computer awake while the app is running.
                        </div>
                      </div>
                      <Toggle
                        checked={settings.preventSleep}
                        onChange={(v) => onUpdateSettings({ preventSleep: v })}
                      />
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <div>
                        <div className="text-sm font-medium text-ink-strong">Keep in menu bar</div>
                        <div className="text-xs text-ink-muted">
                          Stay accessible in the background when windows are closed.
                        </div>
                      </div>
                      <Toggle
                        checked={settings.keepInMenuBar}
                        onChange={(v) => onUpdateSettings({ keepInMenuBar: v })}
                      />
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <div>
                        <div className="text-sm font-medium text-ink-strong">
                          Automatic check for updates
                        </div>
                        <div className="text-xs text-ink-muted">
                          Prompt when a new open-source release is available.
                        </div>
                      </div>
                      <Toggle
                        checked={settings.autoUpdate}
                        onChange={(v) => onUpdateSettings({ autoUpdate: v })}
                      />
                    </div>
                  </div>
                </section>

                <section>
                  <h3 className="mb-2 text-xs font-semibold text-ink-strong">Version</h3>
                  <div className="flex items-center justify-between rounded-xl border border-line bg-card/60 px-4 py-3 text-sm">
                    <span className="text-ink-strong">App version</span>
                    <span className="font-mono text-xs text-ink-muted">0.1.0</span>
                  </div>
                </section>
              </>
            )}

            {tab === "appearance" && (
              <>
                <section>
                  <h3 className="mb-2.5 text-xs font-semibold text-ink-strong">Chat</h3>
                  <div className="flex items-center justify-between rounded-xl border border-line bg-card/60 px-4 py-3">
                    <div>
                      <div className="text-sm font-medium text-ink-strong">Conversation steps</div>
                      <div className="text-xs text-ink-muted">
                        Choose how much detail is shown during a conversation.
                      </div>
                    </div>
                    <Segmented
                      value={settings.conversationSteps}
                      onChange={(v) => onUpdateSettings({ conversationSteps: v })}
                      options={[
                        { value: "default", label: "Default" },
                        { value: "verbose", label: "Verbose" },
                      ]}
                    />
                  </div>
                </section>

                <section>
                  <h3 className="mb-2.5 text-xs font-semibold text-ink-strong">Appearance</h3>
                  <div className="divide-y divide-line rounded-xl border border-line bg-card/60">
                    <div className="flex items-center justify-between px-4 py-3">
                      <span className="text-sm font-medium text-ink-strong">Theme</span>
                      <Segmented<ThemeMode>
                        value={settings.themeMode}
                        onChange={(mode) => {
                          const target =
                            mode === "dark"
                              ? "everforest-dark"
                              : mode === "light"
                                ? "everforest"
                                : settings.presetId;
                          const preset = THEME_PRESETS.find((p) => p.id === target);
                          onUpdateSettings({
                            themeMode: mode,
                            ...(preset
                              ? {
                                  presetId: preset.id,
                                  customBg: "",
                                  customFg: "",
                                  customAccent: "",
                                }
                              : {}),
                          });
                        }}
                        options={[
                          { value: "system", label: <Monitor className="h-3.5 w-3.5" /> },
                          { value: "light", label: <Sun className="h-3.5 w-3.5" /> },
                          { value: "dark", label: <Moon className="h-3.5 w-3.5" /> },
                        ]}
                      />
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <span className="text-sm font-medium text-ink-strong">Contrast</span>
                      <Segmented
                        value={settings.contrast}
                        onChange={(v) => onUpdateSettings({ contrast: v })}
                        options={[
                          { value: "default", label: "Default" },
                          { value: "strong", label: "Strong" },
                        ]}
                      />
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <span className="text-sm font-medium text-ink-strong">Font size</span>
                      <select
                        value={settings.fontSize}
                        onChange={(e) => onUpdateSettings({ fontSize: Number(e.target.value) })}
                        className="rounded-lg border border-line bg-canvas px-2.5 py-1 text-xs text-ink-strong focus:border-accent focus:outline-none"
                      >
                        <option value={13}>13px</option>
                        <option value={14}>14px</option>
                        <option value={15}>15px</option>
                        <option value={16}>16px</option>
                      </select>
                    </div>
                  </div>
                </section>

                <section>
                  <h3 className="mb-2.5 text-xs font-semibold text-ink-strong">Theme Palette</h3>
                  <div className="divide-y divide-line rounded-xl border border-line bg-card/60">
                    <div className="flex items-center justify-between px-4 py-3">
                      <span className="text-sm font-medium text-ink-strong">Preset</span>
                      <select
                        value={settings.presetId}
                        onChange={(e) => applyPresetTheme(e.target.value)}
                        className="rounded-lg border border-line bg-canvas px-2.5 py-1 text-xs text-ink-strong focus:border-accent focus:outline-none"
                      >
                        {THEME_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {[
                      { label: "Background", key: "customBg" as const, value: settings.customBg },
                      { label: "Foreground", key: "customFg" as const, value: settings.customFg },
                      { label: "Accent", key: "customAccent" as const, value: settings.customAccent },
                    ].map((row) => (
                      <div key={row.key} className="flex items-center justify-between px-4 py-3">
                        <span className="text-sm font-medium text-ink-strong">{row.label}</span>
                        <label className="flex items-center gap-2 rounded-lg border border-line bg-canvas px-2 py-1">
                          <input
                            type="color"
                            value={row.value}
                            onChange={(e) => onUpdateSettings({ [row.key]: e.target.value })}
                            className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
                          />
                          <span className="font-mono text-xs text-ink-strong uppercase">
                            {row.value}
                          </span>
                        </label>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}

            {tab === "providers" && (
              <section className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-ink-strong">Connected Providers</h3>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Add a provider to connect its API key or local server and load models.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openAddProviderModal}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg shadow-sm transition hover:opacity-90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Provider
                  </button>
                </div>

                {connectedProviders.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-card/40 px-6 py-10 text-center">
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-card text-accent">
                      <KeyRound className="h-4 w-4" />
                    </div>
                    <div className="text-sm font-medium text-ink-strong">
                      No providers connected yet
                    </div>
                    <p className="mt-1 max-w-xs text-xs text-ink-muted">
                      Connect OpenCode Zen, Groq, OpenRouter, Gemini, OpenAI, or Ollama to start using cloud or local models.
                    </p>
                    <button
                      type="button"
                      onClick={openAddProviderModal}
                      className="mt-4 flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg transition hover:opacity-90"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Provider
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {PROVIDER_DEFS.filter((p) => connectedProviders.includes(p.id)).map((prov) => {
                      const status = providerStatus[prov.id];
                      const effectiveBase =
                        prov.authType === "local" && providerKeys[`${prov.id}__url`]
                          ? providerKeys[`${prov.id}__url`]
                          : prov.baseUrl;
                      return (
                        <div
                          key={prov.id}
                          className="rounded-xl border border-line bg-card/70 px-4 py-3"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 text-sm font-medium text-ink-strong">
                                <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
                                <span className="truncate">{prov.name}</span>
                              </div>
                              <div className="mt-0.5 truncate font-mono text-[10px] text-ink-subtle">
                                {effectiveBase}
                              </div>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              <div className="relative">
                                <select
                                  aria-label={`Load models for ${prov.name}`}
                                  disabled={loadingProvider === prov.id}
                                  value={loadingProvider === prov.id ? "__loading__" : providerLoadModes[prov.id] ?? "free"}
                                  onChange={(e) => {
                                    const mode = e.target.value as "free" | "top" | "all" | "__loading__";
                                    if (!mode || mode === "__loading__") return;
                                    void handleLoadProviderModels(prov, mode);
                                  }}
                                  className="h-[26px] cursor-pointer appearance-none rounded-lg border border-transparent bg-accent pl-2.5 pr-6 text-[11px] font-medium text-accent-fg transition hover:opacity-90 focus:outline-none disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  {loadingProvider === prov.id && (
                                    <option value="__loading__" disabled className="bg-card text-ink-strong">
                                      Loading…
                                    </option>
                                  )}
                                  <option value="free" className="bg-card text-ink-strong">
                                    Load Free
                                  </option>
                                  <option value="top" className="bg-card text-ink-strong">
                                    Top 12
                                  </option>
                                  <option value="all" className="bg-card text-ink-strong">
                                    All Models
                                  </option>
                                </select>
                                <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-accent-fg/80" />
                              </div>
                              <button
                                type="button"
                                onClick={() => openEditProviderModal(prov)}
                                className="rounded-lg border border-line bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-muted transition hover:border-accent hover:text-ink-strong"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProvider(prov)}
                                className="rounded-lg p-1.5 text-ink-subtle transition hover:bg-hover hover:text-red-500"
                                title="Remove provider"
                                aria-label={`Remove ${prov.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          {status && <p className="mt-1.5 text-[11px] text-ink-muted">{status}</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {tab === "models" && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-card/60 px-4 py-2.5">
                  <span className="text-xs text-ink-muted">
                    API keys are managed on the <strong className="text-ink-strong">Providers</strong> page. Toggle models on or off below.
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab("providers")}
                    className="rounded-lg border border-line bg-canvas px-2.5 py-1 text-xs font-medium text-accent transition hover:bg-hover"
                  >
                    Manage Providers →
                  </button>
                </div>

                <section className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-ink-strong">Connected Models</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setFetchStatus(null);
                        setAddModelModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg shadow-sm transition hover:opacity-90"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Model
                    </button>
                  </div>
                  {(() => {
                    const labelFor = (m: ModelProfile) => {
                      if (m.bundled || m.kind === "local_gguf") return "Built-in";
                      const url = (m.base_url ?? "").toLowerCase();
                      if (url.includes("api.openai.com")) return "OpenAI (ChatGPT)";
                      if (url.includes("api.anthropic.com")) return "Anthropic (Claude)";
                      if (url.includes("generativelanguage.googleapis.com")) return "Google Gemini";
                      if (url.includes("openrouter.ai")) return "OpenRouter";
                      if (url.includes("api.groq.com")) return "Groq";
                      if (url.includes("api.x.ai")) return "xAI (Grok)";
                      if (url.includes("api.deepseek.com")) return "DeepSeek";
                      if (url.includes("api.mistral.ai")) return "Mistral";
                      if (url.includes("api.together.xyz")) return "Together AI";
                      if (url.includes("api.fireworks.ai")) return "Fireworks AI";
                      if (url.includes("api.perplexity.ai")) return "Perplexity";
                      if (url.includes("opencode.ai")) return "OpenCode Zen";
                      if (url.includes("11434")) return "Ollama (Local)";
                      if (url.includes("1234")) return "LM Studio (Local)";
                      const parts = m.subtitle.split("·").map((s) => s.trim()).filter(Boolean);
                      return parts.length > 1 ? parts[parts.length - 1] : "Custom";
                    };
                    const grouped = new Map<string, ModelProfile[]>();
                    for (const m of models) {
                      const k = labelFor(m);
                      grouped.set(k, [...(grouped.get(k) ?? []), m]);
                    }
                    const ordered = Array.from(grouped.entries()).sort((a, b) =>
                      a[0] === "Built-in" ? -1 : b[0] === "Built-in" ? 1 : a[0].localeCompare(b[0])
                    );
                    return ordered.map(([provider, items]) => (
                      <div key={provider} className="space-y-2">
                        <div className="flex items-center justify-between px-1">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                            {provider}
                          </span>
                          <span className="text-[10px] text-ink-subtle">
                            {items.filter((x) => x.enabled !== false).length}/{items.length} enabled
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {items.map((m) => {
                            const active = m.id === activeModelId;
                            const isEnabled = m.enabled !== false;
                            return (
                              <div
                                key={m.id}
                                className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 transition ${
                                  !isEnabled
                                    ? "border-line/60 bg-card/30 opacity-65"
                                    : active
                                      ? "border-accent bg-accent-soft"
                                      : "border-line bg-card/60 hover:bg-card"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!isEnabled) onToggleModel(m.id);
                                    onSelectModel(m.id);
                                  }}
                                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                                >
                                  {m.bundled ? (
                                    <ElectronLogo className="h-5 w-5 shrink-0" />
                                  ) : m.kind === "local_gguf" ? (
                                    <Cpu className="h-4 w-4 shrink-0 text-accent" />
                                  ) : (
                                    <Globe className="h-4 w-4 shrink-0 text-ink-muted" />
                                  )}
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 truncate text-sm font-medium text-ink-strong">
                                      <span className="truncate">{m.name}</span>
                                      {m.bundled && (
                                        <span className="shrink-0 rounded-md border border-line bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                                          Built-in
                                        </span>
                                      )}
                                    </div>
                                    <div className="truncate text-xs text-ink-muted">{m.subtitle}</div>
                                  </div>
                                </button>
                                <div className="flex shrink-0 items-center gap-2">
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={isEnabled}
                                    aria-label={`Toggle ${m.name}`}
                                    onClick={() => onToggleModel(m.id)}
                                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                                      isEnabled ? "bg-accent" : "bg-line"
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                                        isEnabled ? "translate-x-[18px]" : "translate-x-[3px]"
                                      }`}
                                    />
                                  </button>
                                  {!m.bundled && (
                                    <button
                                      type="button"
                                      onClick={() => onRemoveModel(m.id)}
                                      className="rounded-lg p-1.5 text-ink-subtle hover:bg-hover hover:text-red-600"
                                      aria-label={`Remove ${m.name}`}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ));
                  })()}
                </section>

                {addModelModalOpen && (
                  <div
                    className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
                    onClick={() => setAddModelModalOpen(false)}
                  >
                    <form
                      onSubmit={handleAddModel}
                      onClick={(e) => e.stopPropagation()}
                      className="w-full max-w-lg space-y-3 rounded-2xl border border-line bg-canvas p-5 shadow-2xl"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
                        <h3 className="text-sm font-semibold text-ink-strong">Add Model</h3>
                        <button
                          type="button"
                          onClick={() => setAddModelModalOpen(false)}
                          className="rounded-full border border-line bg-card p-1 text-ink-muted transition hover:text-ink-strong"
                          aria-label="Close add model modal"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Display name"
                          className="rounded-lg border border-line bg-card px-3 py-2 text-xs text-ink-strong outline-none focus:border-accent"
                          required
                          autoFocus
                        />
                        <select
                          value={kind}
                          onChange={(e) => setKind(e.target.value as ProviderKind)}
                          className="rounded-lg border border-line bg-card px-3 py-2 text-xs text-ink-strong outline-none focus:border-accent"
                        >
                          <option value="open_ai_compat">OpenAI-compatible API</option>
                          <option value="local_gguf">Local GGUF (llama.cpp)</option>
                        </select>
                      </div>
                      {kind === "local_gguf" && (
                        <input
                          type="text"
                          value={modelPath}
                          onChange={(e) => setModelPath(e.target.value)}
                          placeholder="Path to .gguf weights"
                          className="w-full rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink-strong outline-none focus:border-accent"
                        />
                      )}
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <input
                          type="text"
                          value={baseUrl}
                          onChange={(e) => setBaseUrl(e.target.value)}
                          placeholder={kind === "local_gguf" ? "Optional llama-server URL" : "Base URL"}
                          className="rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink-strong outline-none focus:border-accent"
                        />
                        <input
                          type="text"
                          value={modelId}
                          onChange={(e) => setModelId(e.target.value)}
                          placeholder="Model ID"
                          className="rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink-strong outline-none focus:border-accent"
                        />
                      </div>
                      {kind === "open_ai_compat" && (
                        <input
                          type="password"
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                          placeholder="API key (optional for Ollama / LM Studio)"
                          className="w-full rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink-strong outline-none focus:border-accent"
                        />
                      )}
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        {kind === "open_ai_compat" && (
                          <button
                            type="button"
                            disabled={fetchingFree}
                            onClick={() => void handleLoadFreeModels()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3.5 py-2 text-xs font-medium text-ink-strong transition hover:border-accent hover:text-accent disabled:opacity-50"
                          >
                            {fetchingFree ? "Loading…" : "Load Free Models"}
                          </button>
                        )}
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-medium text-accent-fg transition hover:opacity-90"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Model
                        </button>
                      </div>
                      {fetchStatus && (
                        <p className="text-[11px] text-ink-muted">{fetchStatus}</p>
                      )}
                    </form>
                  </div>
                )}
              </>
            )}

            {tab === "permissions" && (
              <div className="space-y-5">
                <section className="divide-y divide-line rounded-xl border border-line bg-card/60">
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <div className="text-sm font-medium text-ink-strong">Execution Policy</div>
                      <div className="text-xs text-ink-muted">
                        Choose when the agent asks before running commands or editing files.
                      </div>
                    </div>
                    <Segmented
                      value={settings.permissionLevel}
                      onChange={(v) => onUpdateSettings({ permissionLevel: v })}
                      options={[
                        { value: "ask", label: "Ask" },
                        { value: "balanced", label: "Balanced" },
                        { value: "turbo", label: "Turbo" },
                      ]}
                    />
                  </div>
                </section>

                <section className="space-y-2">
                  <h3 className="px-1 text-xs font-semibold text-ink-strong">Tool Access (Live Enforced)</h3>
                  <div className="divide-y divide-line rounded-xl border border-line bg-card/60">
                    {(
                      [
                        {
                          key: "fileRead",
                          label: "File Reading & Search",
                          desc: "Allow list_dir, glob, grep, read_file, git_status, and git_diff.",
                        },
                        {
                          key: "fileWrite",
                          label: "File Writing & Editing",
                          desc: "Allow write_file and edit_file inside your active workspace.",
                        },
                        {
                          key: "terminal",
                          label: "Terminal & Shell Commands",
                          desc: "Allow run_command, start_background, task_status, and kill_task.",
                        },
                        {
                          key: "web",
                          label: "Web & Internet Access",
                          desc: "Allow web_search and fetch_url for live docs and facts.",
                        },
                        {
                          key: "browser",
                          label: "Browser Automation (Playwright)",
                          desc: "Allow browser_navigate, snapshot, click, type, and screenshot.",
                        },
                        {
                          key: "subagents",
                          label: "Subagent Delegation",
                          desc: "Allow spawn_subagent to run focused child agent tasks.",
                        },
                      ] as Array<{ key: keyof ToolPermissions; label: string; desc: string }>
                    ).map((item) => {
                      const perms = settings.toolPermissions ?? DEFAULT_TOOL_PERMISSIONS;
                      const enabled = perms[item.key] !== false;
                      return (
                        <div key={item.key} className="flex items-center justify-between gap-3 px-4 py-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-ink-strong">{item.label}</div>
                            <div className="text-xs text-ink-muted">{item.desc}</div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            aria-label={`Toggle ${item.label}`}
                            onClick={() =>
                              onUpdateSettings({
                                toolPermissions: { ...perms, [item.key]: !enabled },
                              })
                            }
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                              enabled ? "bg-accent" : "bg-line"
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                                enabled ? "translate-x-[18px]" : "translate-x-[3px]"
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-xs font-semibold text-ink-strong">System OS Permissions</h3>
                    {onOpenOnboarding && (
                      <button
                        type="button"
                        onClick={onOpenOnboarding}
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        Open OS Setup Guide →
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-line rounded-xl border border-line bg-card/60">
                    {getOsGuide().steps.map((s) => (
                      <div key={s.title} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-ink-strong">{s.title}</div>
                          <div className="text-xs text-ink-muted">{s.detail}</div>
                          {s.command && (
                            <code className="mt-1.5 inline-block rounded bg-canvas px-2 py-0.5 font-mono text-[11px] text-ink-strong border border-line">
                              {s.command}
                            </code>
                          )}
                        </div>
                        {s.actionHref && s.actionLabel && (
                          <a
                            href={s.actionHref}
                            className="shrink-0 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong transition hover:border-accent hover:text-accent"
                          >
                            {s.actionLabel} →
                          </a>
                        )}
                      </div>
                    ))}
                    <div className="px-4 py-3">
                      <div className="text-sm font-medium text-ink-strong">Built-in Safety Guardrails</div>
                      <div className="mt-1 text-xs text-ink-muted">
                        Destructive commands (<code className="font-mono text-ink-strong">rm -rf /</code>, <code className="font-mono text-ink-strong">sudo</code>, <code className="font-mono text-ink-strong">git push --force</code>, <code className="font-mono text-ink-strong">git reset --hard</code>, <code className="font-mono text-ink-strong">mkfs</code>, <code className="font-mono text-ink-strong">dd if=</code>) are automatically blocked or flagged for approval.
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {tab === "environments" && (() => {
              const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:1420";
              const remoteUrl = `${origin}/?remote=${encodeURIComponent(rcDeviceName.trim() || "electron")}`;
              const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=6&data=${encodeURIComponent(remoteUrl)}`;
              return (
                <div className="space-y-5">
                  {/* Remote Control */}
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-ink-muted">Remote Control</div>
                    <div className="divide-y divide-line/60 overflow-hidden rounded-xl border border-line bg-card/70">
                      <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                        <div>
                          <div className="text-sm font-medium text-ink-strong">
                            Enable Remote Control
                          </div>
                          <div className="text-xs text-ink-muted">
                            Work with local agents from your phone or another device.
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={rcEnabled}
                          onClick={() => {
                            const next = !rcEnabled;
                            setRcEnabled(next);
                            try { localStorage.setItem("eai_harness_rc_enabled_v1", next ? "1" : "0"); } catch {}
                          }}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                            rcEnabled ? "bg-accent" : "bg-line"
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-card shadow transition-transform ${
                              rcEnabled ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>

                      {rcEnabled && (
                        <div className="flex flex-col gap-4 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="text-xs font-medium text-ink-muted">Device name</div>
                            <input
                              value={rcDeviceName}
                              onChange={(e) => {
                                setRcDeviceName(e.target.value);
                                try { localStorage.setItem("eai_harness_rc_device_v1", e.target.value); } catch {}
                              }}
                              className="w-full rounded-lg border border-line bg-canvas px-3 py-1.5 font-mono text-xs text-ink-strong focus:border-accent focus:outline-none"
                            />
                            <p className="text-[11px] leading-relaxed text-ink-muted">
                              Scan the QR code to open on your phone, or{" "}
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(remoteUrl);
                                    setRcCopied(true);
                                    window.setTimeout(() => setRcCopied(false), 1800);
                                  } catch {}
                                }}
                                className="font-medium text-accent hover:underline"
                              >
                                {rcCopied ? "copied!" : "copy link"}
                              </button>
                              . Works on same Wi-Fi (run with <code>--host</code>) or remotely via Tailscale / Cloudflare Tunnel.
                            </p>
                          </div>
                          <img
                            src={qrUrl}
                            alt="Remote Control QR code"
                            className="h-24 w-24 shrink-0 rounded-lg border border-line bg-white p-1"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Network secrets */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-medium text-ink-muted">
                        <span>Network secrets</span>
                        <span className="rounded-full bg-hover px-1.5 py-0.5 text-[10px] font-semibold">
                          {netSecrets.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          saveNetSecrets([...netSecrets, { id: uid(), host: "", key: "", value: "" }])
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-[11px] font-medium text-accent-fg hover:opacity-90"
                      >
                        <Plus className="h-3 w-3" />
                        Add secret
                      </button>
                    </div>
                    {netSecrets.length === 0 ? (
                      <div className="rounded-xl border border-line bg-card/50 px-4 py-3 text-xs text-ink-subtle">
                        No global network secrets saved yet.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {netSecrets.map((s) => (
                          <div
                            key={s.id}
                            className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-card/70 p-2.5 sm:grid-cols-[1fr_1fr_1fr_auto]"
                          >
                            <input
                              value={s.host}
                              onChange={(e) =>
                                saveNetSecrets(netSecrets.map((x) => (x.id === s.id ? { ...x, host: e.target.value } : x)))
                              }
                              placeholder="api.example.com"
                              className="rounded-lg border border-line bg-canvas px-2.5 py-1 font-mono text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                            />
                            <input
                              value={s.key}
                              onChange={(e) =>
                                saveNetSecrets(netSecrets.map((x) => (x.id === s.id ? { ...x, key: e.target.value } : x)))
                              }
                              placeholder="Header / Key"
                              className="rounded-lg border border-line bg-canvas px-2.5 py-1 font-mono text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                            />
                            <input
                              type="password"
                              value={s.value}
                              onChange={(e) =>
                                saveNetSecrets(netSecrets.map((x) => (x.id === s.id ? { ...x, value: e.target.value } : x)))
                              }
                              placeholder="Secret value"
                              className="rounded-lg border border-line bg-canvas px-2.5 py-1 font-mono text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => saveNetSecrets(netSecrets.filter((x) => x.id !== s.id))}
                              className="rounded-lg p-1.5 text-ink-subtle hover:bg-hover hover:text-red-500"
                              title="Delete secret"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Environment variables */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-medium text-ink-muted">
                        <span>Environment variables</span>
                        <span className="rounded-full bg-hover px-1.5 py-0.5 text-[10px] font-semibold">
                          {envVars.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          saveEnvVars([...envVars, { id: uid(), name: "", value: "" }])
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-[11px] font-medium text-accent-fg hover:opacity-90"
                      >
                        <Plus className="h-3 w-3" />
                        Add variable
                      </button>
                    </div>
                    {envVars.length === 0 ? (
                      <div className="rounded-xl border border-line bg-card/50 px-4 py-3 text-xs text-ink-subtle">
                        No global environment variables saved yet.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {envVars.map((v) => (
                          <div
                            key={v.id}
                            className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-card/70 p-2.5 sm:grid-cols-[1fr_1.4fr_auto]"
                          >
                            <input
                              value={v.name}
                              onChange={(e) =>
                                saveEnvVars(envVars.map((x) => (x.id === v.id ? { ...x, name: e.target.value } : x)))
                              }
                              placeholder="VARIABLE_NAME"
                              className="rounded-lg border border-line bg-canvas px-2.5 py-1 font-mono text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                            />
                            <input
                              value={v.value}
                              onChange={(e) =>
                                saveEnvVars(envVars.map((x) => (x.id === v.id ? { ...x, value: e.target.value } : x)))
                              }
                              placeholder="value"
                              className="rounded-lg border border-line bg-canvas px-2.5 py-1 font-mono text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => saveEnvVars(envVars.filter((x) => x.id !== v.id))}
                              className="rounded-lg p-1.5 text-ink-subtle hover:bg-hover hover:text-red-500"
                              title="Delete variable"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Default workspace root */}
                  <div className="rounded-xl border border-line bg-card/60 p-4">
                    <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-ink-strong">
                      <FolderOpen className="h-3.5 w-3.5" />
                      Default workspace root
                    </label>
                    <input
                      type="text"
                      value={workspacePath}
                      onChange={(e) => onWorkspaceChange(e.target.value)}
                      className="w-full rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink-strong outline-none focus:border-accent"
                    />
                  </div>
                </div>
              );
            })()}

            {tab === "notifications" && (
              <div className="space-y-5">
                {/* General */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-ink-muted">General</div>
                  <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-card/70 px-4 py-3.5">
                    <div>
                      <div className="text-sm font-medium text-ink-strong">
                        Enable notifications for agent
                      </div>
                      <div className="text-xs text-ink-muted">
                        Show system notifications when your action is needed or the agent finishes.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={notifPrefs.enabled}
                      onClick={() => {
                        const next = !notifPrefs.enabled;
                        updateNotifPref({ enabled: next });
                        if (next && typeof Notification !== "undefined" && Notification.permission === "default") {
                          void Notification.requestPermission();
                        }
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                        notifPrefs.enabled ? "bg-accent" : "bg-line"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-card shadow transition-transform ${
                          notifPrefs.enabled ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Sound */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-ink-muted">Sound</div>
                  <div className="divide-y divide-line/60 overflow-hidden rounded-xl border border-line bg-card/70">
                    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                      <div>
                        <div className="text-sm font-medium text-ink-strong">
                          Enable sounds for agent
                        </div>
                        <div className="text-xs text-ink-muted">
                          Play a sound when your action is needed or the agent finishes.
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={notifPrefs.sound}
                        onClick={() => updateNotifPref({ sound: !notifPrefs.sound })}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                          notifPrefs.sound ? "bg-accent" : "bg-line"
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-card shadow transition-transform ${
                            notifPrefs.sound ? "translate-x-6" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                      <div>
                        <div className="text-sm font-medium text-ink-strong">Volume</div>
                        <div className="text-xs text-ink-muted">
                          Set the volume of agent sounds.
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={notifPrefs.volume}
                          onChange={(e) => updateNotifPref({ volume: Number(e.target.value) })}
                          className="h-1.5 w-28 cursor-pointer accent-[var(--accent)]"
                        />
                        <span className="w-9 text-right font-mono text-xs text-ink-strong">
                          {notifPrefs.volume}%
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* System Preferences */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-ink-muted">Notifications</div>
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-card/70 px-4 py-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-ink-strong">
                        Notification settings
                      </div>
                      <div className="text-xs text-ink-muted">
                        To modify notification settings, open your operating system&apos;s system preferences.
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const ok = sendHarnessNotification(
                            "test",
                            "Electron AI Harness",
                            "Agent notifications are working!"
                          );
                          setNotifTestStatus(
                            ok ? "Test notification sent" : "Played test sound"
                          );
                          window.setTimeout(() => setNotifTestStatus(""), 2500);
                        }}
                        className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong hover:border-accent"
                      >
                        Test
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof Notification !== "undefined" && Notification.permission === "default") {
                            void Notification.requestPermission();
                          }
                          const api = (window as unknown as {
                            __TAURI__?: { core?: { invoke?: (c: string, a?: Record<string, unknown>) => Promise<unknown> } };
                          }).__TAURI__?.core?.invoke;
                          if (api) {
                            void api("open_external_url", {
                              url: "x-apple.systempreferences:com.apple.Notifications-Settings.extension",
                            }).catch(() => {});
                          }
                        }}
                        className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong hover:border-accent"
                      >
                        Open System Preferences
                      </button>
                    </div>
                  </div>
                  {notifTestStatus && (
                    <div className="text-xs font-medium text-accent">{notifTestStatus}</div>
                  )}
                </div>
              </div>
            )}

            {tab === "shortcuts" && (() => {
              const q = shortcutQuery.trim().toLowerCase();
              const categories: Array<ShortcutDef["category"]> = [
                "Navigation",
                "Conversation",
                "Layout Controls",
              ];
              return (
                <div
                  className="space-y-4"
                  onKeyDown={(e) => {
                    if (!recordingId) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.key === "Escape") {
                      setRecordingId(null);
                      return;
                    }
                    const combo = eventToCombo(e.nativeEvent);
                    if (combo) updateShortcut(recordingId, combo);
                  }}
                >
                  <div className="flex items-center gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-card/70 px-3 py-2">
                      <Search className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                      <input
                        value={shortcutQuery}
                        onChange={(e) => setShortcutQuery(e.target.value)}
                        placeholder="Search shortcuts…"
                        className="min-w-0 flex-1 bg-transparent text-xs text-ink-strong placeholder:text-ink-subtle focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShortcuts(DEFAULT_SHORTCUTS);
                        saveShortcuts(DEFAULT_SHORTCUTS);
                        setRecordingId(null);
                      }}
                      className="shrink-0 rounded-xl border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink-strong hover:border-accent"
                    >
                      Reset All
                    </button>
                  </div>

                  {categories.map((cat) => {
                    const items = shortcuts.filter(
                      (s) =>
                        s.category === cat &&
                        (!q || s.label.toLowerCase().includes(q) || s.combo.toLowerCase().includes(q))
                    );
                    if (items.length === 0) return null;
                    return (
                      <div key={cat} className="space-y-1.5">
                        <div className="px-1 text-xs font-medium text-ink-muted">{cat}</div>
                        <div className="divide-y divide-line/60 overflow-hidden rounded-xl border border-line bg-card/70">
                          {items.map((item) => {
                            const isRec = recordingId === item.id;
                            return (
                              <div
                                key={item.id}
                                className="flex items-center justify-between gap-3 px-4 py-2.5"
                              >
                                <span className="min-w-0 truncate text-xs font-medium text-ink-strong">
                                  {item.label}
                                </span>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setRecordingId(isRec ? null : item.id)}
                                    className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition ${
                                      isRec
                                        ? "border-accent bg-accent-soft text-accent animate-pulse"
                                        : "border-line bg-canvas text-ink-strong hover:border-accent"
                                    }`}
                                    title="Click to rebind shortcut"
                                  >
                                    {isRec ? "Press keys…" : formatShortcutCombo(item.combo)}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateShortcut(item.id, "")}
                                    disabled={!item.combo}
                                    className="rounded p-1 text-ink-subtle hover:bg-hover hover:text-red-500 disabled:opacity-30"
                                    title="Remove shortcut"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            {tab === "voice" && (
              <div className="space-y-4">
                <div className="text-xs font-medium text-ink-muted">Voice mode</div>
                <div className="divide-y divide-line/60 overflow-hidden rounded-xl border border-line bg-card/70">
                  {/* Voice selector */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div>
                      <div className="text-sm font-medium text-ink-strong">Voice</div>
                      <div className="text-xs text-ink-muted">
                        System voice used for spoken replies and previews.
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={voicePrefs.voiceName}
                        onChange={(e) => updateVoicePref({ voiceName: e.target.value })}
                        className="max-w-[190px] rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
                      >
                        <option value="">System default</option>
                        {systemVoices.map((v) => (
                          <option key={`${v.name}-${v.lang}`} value={v.name}>
                            {v.name} ({v.lang})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => speakPreview("Hello! I am Electron AI.", voicePrefs)}
                        className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong hover:border-accent"
                      >
                        Test
                      </button>
                    </div>
                  </div>

                  {/* Microphone selector */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div>
                      <div className="text-sm font-medium text-ink-strong">Microphone</div>
                      <div className="text-xs text-ink-muted">
                        Input device for voice mode and dictation.
                      </div>
                    </div>
                    <select
                      value={voicePrefs.micDeviceId}
                      onChange={(e) => updateVoicePref({ micDeviceId: e.target.value })}
                      className="max-w-[220px] rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
                    >
                      <option value="default">System default</option>
                      {micDevices
                        .filter((d) => d.deviceId && d.deviceId !== "default")
                        .map((d, i) => (
                          <option key={d.deviceId} value={d.deviceId}>
                            {d.label || `Microphone ${i + 1}`}
                          </option>
                        ))}
                    </select>
                  </div>

                  {/* Dictation Language */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div>
                      <div className="text-sm font-medium text-ink-strong">Dictation language</div>
                      <div className="text-xs text-ink-muted">
                        Preferred language for speech-to-text input.
                      </div>
                    </div>
                    <select
                      value={voicePrefs.lang}
                      onChange={(e) => updateVoicePref({ lang: e.target.value })}
                      className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
                    >
                      <option value="en-US">English (US)</option>
                      <option value="en-IN">English (India)</option>
                      <option value="en-GB">English (UK)</option>
                      <option value="hi-IN">Hindi</option>
                      <option value="es-ES">Spanish</option>
                      <option value="fr-FR">French</option>
                      <option value="de-DE">German</option>
                      <option value="ja-JP">Japanese</option>
                    </select>
                  </div>

                  {/* Volume */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div>
                      <div className="text-sm font-medium text-ink-strong">Volume</div>
                      <div className="text-xs text-ink-muted">
                        How loud Electron AI&apos;s voice is.
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={voicePrefs.volume}
                        onChange={(e) => updateVoicePref({ volume: Number(e.target.value) })}
                        className="h-1.5 w-28 cursor-pointer accent-[var(--accent)]"
                      />
                      <span className="w-9 text-right font-mono text-xs text-ink-strong">
                        {voicePrefs.volume}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === "browser" && (
              <div className="space-y-5">
                {/* Built-in Browser */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-ink-muted">Built-in Browser</div>
                  <div className="divide-y divide-line/60 overflow-hidden rounded-xl border border-line bg-card/70">
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                      <div>
                        <div className="text-sm font-medium text-ink-strong">Open links in</div>
                        <div className="text-xs text-ink-muted">
                          Choose where links open by default when clicked.
                        </div>
                      </div>
                      <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => updateBrowserPref({ openLinksIn: "external" })}
                          className={`rounded-md px-3 py-1 transition ${
                            browserPrefs.openLinksIn === "external"
                              ? "bg-card font-medium text-ink-strong shadow-sm"
                              : "text-ink-muted hover:text-ink-strong"
                          }`}
                        >
                          External Browser
                        </button>
                        <button
                          type="button"
                          onClick={() => updateBrowserPref({ openLinksIn: "builtin" })}
                          className={`rounded-md px-3 py-1 transition ${
                            browserPrefs.openLinksIn === "builtin"
                              ? "bg-card font-medium text-ink-strong shadow-sm"
                              : "text-ink-muted hover:text-ink-strong"
                          }`}
                        >
                          Built-in Browser
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                      <div>
                        <div className="text-sm font-medium text-ink-strong">Default homepage</div>
                        <div className="text-xs text-ink-muted">
                          Page loaded when opening a new browser tab.
                        </div>
                      </div>
                      <input
                        value={browserPrefs.homepage}
                        onChange={(e) => updateBrowserPref({ homepage: e.target.value })}
                        placeholder="https://www.google.com"
                        className="w-56 rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-ink-strong">Download location</div>
                        <div className="text-xs text-ink-muted">
                          Folder where files downloaded in the built-in browser are saved.
                        </div>
                      </div>
                      <input
                        value={browserPrefs.downloadDir}
                        onChange={(e) => updateBrowserPref({ downloadDir: e.target.value })}
                        className="w-48 rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                      <div>
                        <div className="text-sm font-medium text-ink-strong">Browsing data</div>
                        <div className="text-xs text-ink-muted">
                          Clear cached browser preferences and session state.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setBrowserClearedToast(true);
                          window.setTimeout(() => setBrowserClearedToast(false), 2200);
                        }}
                        className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong hover:border-red-500/50 hover:text-red-400"
                      >
                        {browserClearedToast ? "Cleared!" : "Clear"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Browser Subagent */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-ink-muted">Browser Subagent</div>
                  <div className="space-y-3 rounded-xl border border-line bg-card/70 px-4 py-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-ink-strong">
                          Browser actuation rules
                        </div>
                        <div className="text-xs text-ink-muted">
                          Configure allowed and denied URLs for the browser agent.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingBrowserRules((v) => !v)}
                        className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong hover:border-accent"
                      >
                        {editingBrowserRules ? "Done" : "Edit"}
                      </button>
                    </div>
                    {editingBrowserRules && (
                      <div className="grid gap-3 border-t border-line/60 pt-3 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-emerald-400">
                            Allowed URLs (one per line)
                          </span>
                          <textarea
                            rows={3}
                            value={browserPrefs.allowedUrls}
                            onChange={(e) => updateBrowserPref({ allowedUrls: e.target.value })}
                            placeholder={"https://ucdreams.com/*\nhttps://github.com/*"}
                            className="w-full rounded-lg border border-line bg-canvas p-2 font-mono text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-red-400">
                            Denied URLs (one per line)
                          </span>
                          <textarea
                            rows={3}
                            value={browserPrefs.deniedUrls}
                            onChange={(e) => updateBrowserPref({ deniedUrls: e.target.value })}
                            placeholder={"https://bank.example.com/*"}
                            className="w-full rounded-lg border border-line bg-canvas p-2 font-mono text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {tab === "usage" && (() => {
              const now = Date.now();
              const pad = (n: number) => String(n).padStart(2, "0");
              const todayKey = (() => {
                const d = new Date(now);
                return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
              })();
              const cutoffMs =
                usageRange === "7d"
                  ? now - 7 * 86_400_000
                  : usageRange === "30d"
                    ? now - 30 * 86_400_000
                    : 0;

              const modelOptions = Array.from(
                new Map(usageEvents.map((e) => [e.modelId, e.modelName])).entries()
              );

              const filteredEvents = usageEvents.filter((e) => {
                if (usageRange === "today" && e.date !== todayKey) return false;
                if ((usageRange === "7d" || usageRange === "30d") && e.ts < cutoffMs) return false;
                if (usageModelFilter !== "all" && e.modelId !== usageModelFilter) return false;
                return true;
              });

              const totalTokens = filteredEvents.reduce((acc, e) => acc + e.totalTokens, 0);
              const totalIn = filteredEvents.reduce((acc, e) => acc + e.inputTokens, 0);
              const totalOut = filteredEvents.reduce((acc, e) => acc + e.outputTokens, 0);

              // Group by date (ascending)
              const byDateMap = new Map<string, number>();
              for (const e of filteredEvents) {
                byDateMap.set(e.date, (byDateMap.get(e.date) ?? 0) + e.totalTokens);
              }
              const byDate = Array.from(byDateMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
              const maxDay = Math.max(1, ...byDate.map((d) => d[1]));

              // Group by model (descending)
              const byModelMap = new Map<
                string,
                { name: string; total: number; input: number; output: number; count: number }
              >();
              for (const e of filteredEvents) {
                const cur = byModelMap.get(e.modelId) ?? {
                  name: e.modelName,
                  total: 0,
                  input: 0,
                  output: 0,
                  count: 0,
                };
                cur.total += e.totalTokens;
                cur.input += e.inputTokens;
                cur.output += e.outputTokens;
                cur.count += 1;
                byModelMap.set(e.modelId, cur);
              }
              const byModel = Array.from(byModelMap.values()).sort((a, b) => b.total - a.total);

              return (
                <div className="space-y-5">
                  {/* Responsive Filters */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex flex-wrap rounded-lg border border-line bg-canvas p-0.5 text-[11px]">
                      {(
                        [
                          ["today", "Today"],
                          ["7d", "7 Days"],
                          ["30d", "30 Days"],
                          ["all", "All"],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setUsageRange(id)}
                          className={`rounded-md px-2.5 py-1 transition ${
                            usageRange === id
                              ? "bg-card font-medium text-ink-strong shadow-sm"
                              : "text-ink-muted hover:text-ink-strong"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={usageModelFilter}
                        onChange={(e) => setUsageModelFilter(e.target.value)}
                        className="max-w-[170px] rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                      >
                        <option value="all">All models</option>
                        {modelOptions.map(([id, name]) => (
                          <option key={id} value={id}>
                            {name}
                          </option>
                        ))}
                      </select>
                      {usageEvents.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            clearUsageEvents();
                            setUsageEvents([]);
                          }}
                          className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-[11px] text-ink-muted hover:border-red-500/50 hover:text-red-400"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 4 KPI Cards (2x2 on mobile, 4-col on desktop) */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {[
                      ["Total Tokens", formatTokens(totalTokens)],
                      ["Input", formatTokens(totalIn)],
                      ["Output", formatTokens(totalOut)],
                      ["Requests", String(filteredEvents.length)],
                    ].map(([label, val]) => (
                      <div
                        key={label}
                        className="rounded-xl border border-line bg-card/70 px-3.5 py-3"
                      >
                        <div className="text-[10px] font-medium uppercase tracking-wider text-ink-subtle">
                          {label}
                        </div>
                        <div className="mt-1 font-mono text-lg font-semibold text-ink-strong">
                          {val}
                        </div>
                      </div>
                    ))}
                  </div>

                  {filteredEvents.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-line bg-card/50 px-4 py-10 text-center text-xs text-ink-subtle">
                      No usage recorded for this filter yet. Send a message to start tracking tokens per day &amp; model.
                    </div>
                  ) : (
                    <>
                      {/* Daily Bar Chart */}
                      <div className="space-y-2 rounded-xl border border-line bg-card/70 p-4">
                        <div className="text-xs font-medium text-ink-muted">Daily Token Usage</div>
                        <div className="flex h-36 items-end gap-2 overflow-x-auto pb-1 pt-3">
                          {byDate.map(([date, tok]) => {
                            const pct = Math.max(6, Math.round((tok / maxDay) * 100));
                            return (
                              <div
                                key={date}
                                className="flex min-w-[34px] flex-1 flex-col items-center gap-1"
                                title={`${date}: ${tok.toLocaleString()} tokens`}
                              >
                                <span className="font-mono text-[9px] text-ink-subtle">
                                  {formatTokens(tok)}
                                </span>
                                <div className="flex h-20 w-full items-end justify-center">
                                  <div
                                    style={{ height: `${pct}%` }}
                                    className="w-full max-w-[30px] rounded-t-md bg-accent/85 transition-all"
                                  />
                                </div>
                                <span className="font-mono text-[9px] text-ink-muted">
                                  {date.slice(5)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* By Model Breakdown */}
                      <div className="space-y-2">
                        <div className="px-1 text-xs font-medium text-ink-muted">Usage by Model</div>
                        <div className="divide-y divide-line/60 overflow-hidden rounded-xl border border-line bg-card/70">
                          {byModel.map((m) => {
                            const share = totalTokens > 0 ? Math.round((m.total / totalTokens) * 100) : 0;
                            return (
                              <div key={m.name} className="space-y-1.5 px-4 py-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="font-medium text-ink-strong">{m.name}</span>
                                  <span className="font-mono text-[11px] text-ink-muted">
                                    {formatTokens(m.total)} ({share}%) · {m.count}{" "}
                                    {m.count === 1 ? "req" : "reqs"}
                                  </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                                  <div
                                    style={{ width: `${Math.max(2, share)}%` }}
                                    className="h-full rounded-full bg-accent"
                                  />
                                </div>
                                <div className="flex items-center gap-3 text-[10px] text-ink-subtle">
                                  <span>In: {formatTokens(m.input)}</span>
                                  <span>Out: {formatTokens(m.output)}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      </div>

      {confirmDeleteProvider && (() => {
        const linkedModels = getModelsForProvider(confirmDeleteProvider);
        return (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
            onClick={() => setConfirmDeleteProvider(null)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-line bg-card p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h4 className="text-base font-semibold text-ink-strong">
                Remove {confirmDeleteProvider.name}?
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                This will disconnect <strong className="text-ink-strong">{confirmDeleteProvider.name}</strong>, clear its saved credentials
                {linkedModels.length > 0 ? (
                  <>
                    , and remove <strong className="text-ink-strong">{linkedModels.length}</strong>{" "}
                    {linkedModels.length === 1 ? "model" : "models"} from your Models list.
                  </>
                ) : (
                  "."
                )}
              </p>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteProvider(null)}
                  className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong transition hover:bg-hover"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => removeConnectedProvider(confirmDeleteProvider)}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-red-700"
                >
                  Remove Provider
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {providerModalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={() => setProviderModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-line bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {modalProviderId === null ? (
              <>
                <div className="mb-4 flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-base font-semibold text-ink-strong">Add Provider</h4>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Choose a provider to configure its credentials and models.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setProviderModalOpen(false)}
                    className="rounded-lg p-1 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
                    aria-label="Close"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid max-h-[60vh] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {PROVIDER_DEFS.map((prov) => {
                    const alreadyConnected = connectedProviders.includes(prov.id);
                    return (
                      <button
                        key={prov.id}
                        type="button"
                        onClick={() => {
                          setModalProviderId(prov.id);
                          setDraftKey(providerKeys[prov.id] ?? "");
                          setDraftBaseUrl(providerKeys[`${prov.id}__url`] ?? prov.baseUrl);
                          setDraftCustomName(prov.name);
                          setEditingExistingProvider(false);
                        }}
                        className="flex flex-col items-start rounded-xl border border-line bg-canvas/60 p-3 text-left transition hover:border-accent hover:bg-hover"
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-sm font-medium text-ink-strong">{prov.name}</span>
                          <span className="rounded-full bg-card px-2 py-0.5 text-[10px] font-medium text-ink-muted border border-line">
                            {alreadyConnected
                              ? "Connected"
                              : prov.authType === "local"
                                ? "Local"
                                : "API key"}
                          </span>
                        </div>
                        <span className="mt-1 text-[11px] leading-snug text-ink-muted">
                          {prov.description}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setModalProviderId("custom");
                      setDraftKey("");
                      setDraftBaseUrl("");
                      setDraftCustomName("");
                      setEditingExistingProvider(false);
                    }}
                    className="flex flex-col items-start rounded-xl border border-dashed border-line bg-canvas/40 p-3 text-left transition hover:border-accent hover:bg-hover sm:col-span-2"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-medium text-ink-strong">
                        Custom OpenAI-Compatible
                      </span>
                      <span className="rounded-full border border-line bg-card px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                        Custom
                      </span>
                    </div>
                    <span className="mt-1 text-[11px] text-ink-muted">
                      Connect vLLM, LM Studio, Together, Fireworks, or any OpenAI-compatible URL.
                    </span>
                  </button>
                </div>
              </>
            ) : (() => {
              const selectedDef = PROVIDER_DEFS.find((p) => p.id === modalProviderId);
              const isCustom = modalProviderId === "custom";
              const isLocal = selectedDef?.authType === "local";
              const canSave = isCustom
                ? draftBaseUrl.trim().length > 0
                : isLocal
                  ? true
                  : draftKey.trim().length > 0;

              return (
                <>
                  <div className="mb-4 flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-base font-semibold text-ink-strong">
                        {editingExistingProvider ? "Edit " : "Connect "}
                        {isCustom ? "Custom Provider" : selectedDef?.name}
                      </h4>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {isCustom
                          ? "Enter your OpenAI-compatible endpoint details."
                          : selectedDef?.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProviderModalOpen(false)}
                      className="rounded-lg p-1 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
                      aria-label="Close"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-3">
                    {isCustom && (
                      <div>
                        <label className="mb-1 block text-xs font-medium text-ink-strong">
                          Provider Name
                        </label>
                        <input
                          type="text"
                          value={draftCustomName}
                          onChange={(e) => setDraftCustomName(e.target.value)}
                          placeholder="e.g. LM Studio"
                          className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-strong outline-none focus:border-accent"
                        />
                      </div>
                    )}

                    {(isLocal || isCustom) && (
                      <div>
                        <label className="mb-1 block text-xs font-medium text-ink-strong">
                          {isLocal ? "Local Server URL" : "Base URL"}
                        </label>
                        <input
                          type="text"
                          value={draftBaseUrl}
                          onChange={(e) => setDraftBaseUrl(e.target.value)}
                          placeholder={isLocal ? "http://localhost:11434/v1" : "https://api.example.com/v1"}
                          className="w-full rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink-strong outline-none focus:border-accent"
                        />
                        {isLocal && (
                          <p className="mt-1 text-[11px] text-ink-muted">
                            Runs locally — no API key required.
                          </p>
                        )}
                      </div>
                    )}

                    {(!isLocal || isCustom) && (
                      <div>
                        <label className="mb-1 block text-xs font-medium text-ink-strong">
                          {isCustom ? "API Key (optional)" : selectedDef?.authLabel ?? "API Key"}
                        </label>
                        <input
                          type="password"
                          autoFocus
                          value={draftKey}
                          onChange={(e) => setDraftKey(e.target.value)}
                          placeholder={isCustom ? "sk-..." : selectedDef?.placeholder}
                          className="w-full rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink-strong outline-none focus:border-accent"
                        />
                        {selectedDef && (
                          <p className="mt-1 text-[11px] text-ink-muted">
                            Stored locally in your browser. Endpoint:{" "}
                            <span className="font-mono text-ink-subtle">{selectedDef.baseUrl}</span>
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2">
                    {!editingExistingProvider ? (
                      <button
                        type="button"
                        onClick={() => setModalProviderId(null)}
                        className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-hover hover:text-ink-strong"
                      >
                        Back
                      </button>
                    ) : (
                      <div />
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!canSave}
                        onClick={() => void saveProviderFromModal(false)}
                        className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong transition hover:border-accent disabled:opacity-45"
                      >
                        Save
                      </button>
                      {!isCustom && (
                        <button
                          type="button"
                          disabled={!canSave}
                          onClick={() => void saveProviderFromModal(true)}
                          className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg transition hover:opacity-90 disabled:opacity-45"
                        >
                          Save & Load Free Models
                        </button>
                      )}
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
