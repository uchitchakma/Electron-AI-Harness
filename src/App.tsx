import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  AtSign,
  Building2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  Folder,
  Globe,
  HardDrive,
  LayoutGrid,
  Mic,
  MoreVertical,
  PanelLeft,
  PanelRight,
  Paperclip,
  Plus,
  Search,
  Settings,
  Shield,
  Sparkles,
  Square,
  SquarePen,
  Users,
} from "lucide-react";
import {
  BUNDLED_MODEL,
  DEFAULT_AUTOMATIONS,
  DEFAULT_ORGANIZATIONS,
  DEFAULT_SETTINGS,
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
import { AutomationsView } from "./components/AutomationsView";
import { RightPanel } from "./components/RightPanel";
import { TeamView } from "./components/TeamView";

const STORAGE_MODELS = "eai_harness_models_v1";
const STORAGE_CONVS = "eai_harness_conversations_v2";
const STORAGE_WORKSPACE = "eai_harness_workspace_v1";
const STORAGE_SETTINGS = "eai_harness_settings_v2";
const STORAGE_PLUGINS = "eai_harness_plugins_v1";
const STORAGE_AUTOMATIONS = "eai_harness_automations_v1";
const STORAGE_PROJECTS = "eai_harness_projects_v1";
const STORAGE_ORGS = "eai_harness_orgs_v1";
const STORAGE_TEAM_MSGS = "eai_harness_team_msgs_v1";

interface ProjectItem {
  id: string;
  name: string;
  path: string;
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

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadJson<Partial<AppSettings>>(STORAGE_SETTINGS, {}),
  }));
  const [models, setModels] = useState<ModelProfile[]>(() => {
    const saved = loadJson<ModelProfile[]>(STORAGE_MODELS, []);
    const hasBundled = saved.some((m) => m.id === BUNDLED_MODEL.id);
    return hasBundled ? saved : [BUNDLED_MODEL, ...saved];
  });
  const [activeModelId, setActiveModelId] = useState<string>(BUNDLED_MODEL.id);
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadJson<Conversation[]>(STORAGE_CONVS, [])
  );
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [workspacePath, setWorkspacePath] = useState<string>(() =>
    loadJson<string>(STORAGE_WORKSPACE, ".")
  );
  const [projects, setProjects] = useState<ProjectItem[]>(() => {
    const saved = loadJson<ProjectItem[]>(STORAGE_PROJECTS, []);
    if (saved.length > 0) return saved;
    const initialPath = loadJson<string>(STORAGE_WORKSPACE, ".");
    return [{ id: "default", name: projectNameFromPath(initialPath), path: initialPath }];
  });
  const [addingProject, setAddingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectPath, setNewProjectPath] = useState("");
  const [installedPlugins, setInstalledPlugins] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_PLUGINS, ["llama-cpp-runtime", "workspace-fs", "shell-runner"])
  );
  const [automations, setAutomations] = useState<AutomationItem[]>(() =>
    loadJson<AutomationItem[]>(STORAGE_AUTOMATIONS, DEFAULT_AUTOMATIONS)
  );
  const [orgs, setOrgs] = useState<Organization[]>(() => {
    const saved = loadJson<Organization[]>(STORAGE_ORGS, []);
    return saved.length > 0 ? saved : DEFAULT_ORGANIZATIONS;
  });
  const [activeOrgId, setActiveOrgId] = useState<string>(() => {
    const saved = loadJson<Organization[]>(STORAGE_ORGS, []);
    return saved[0]?.id ?? DEFAULT_ORGANIZATIONS[0].id;
  });
  const [activeTeamId, setActiveTeamId] = useState<string>(() => {
    const saved = loadJson<Organization[]>(STORAGE_ORGS, []);
    return saved[0]?.teams[0]?.id ?? DEFAULT_ORGANIZATIONS[0].teams[0].id;
  });
  const [expandedOrgIds, setExpandedOrgIds] = useState<string[]>(() => [
    DEFAULT_ORGANIZATIONS[0].id,
  ]);
  const [expandedTeamIds, setExpandedTeamIds] = useState<string[]>(() => [
    DEFAULT_ORGANIZATIONS[0].teams[0].id,
  ]);
  const [addingOrg, setAddingOrg] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");
  const [teamMessages, setTeamMessages] = useState<TeamMessage[]>(() =>
    loadJson<TeamMessage[]>(STORAGE_TEAM_MSGS, [])
  );
  const [view, setView] = useState<MainView>("chat");
  const [mode, setMode] = useState<AgentMode>("turbo");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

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
    localStorage.setItem(STORAGE_CONVS, JSON.stringify(conversations));
  }, [conversations]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PROJECTS, JSON.stringify(projects));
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
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConv?.messages.length, busy]);

  const openSettings = (tab: SettingsTab = "general") => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const handleNewChat = () => {
    setView("chat");
    setActiveConvId(null);
    setInput("");
    inputRef.current?.focus();
  };

  const handleSend = async (preset?: string) => {
    const text = (preset ?? input).trim();
    if (!text || busy) return;
    setView("chat");

    const userMsg: Message = {
      id: uid(),
      role: "user",
      content: text,
      created_at: new Date().toISOString(),
    };

    let convId = activeConvId;
    let nextHistory: Message[] = [];

    if (!convId) {
      convId = uid();
      const newConv: Conversation = {
        id: convId,
        title: text.slice(0, 40),
        project: projectLabel,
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
    setBusy(true);

    const streamId = uid();
    const controller = new AbortController();
    abortRef.current = controller;
    let lastPartial = "";
    try {
      const reply = await sendTurn({
        model: activeModel,
        workspacePath,
        history: nextHistory,
        mode,
        signal: controller.signal,
        onToken: (partial) => {
          lastPartial = partial;
          const draft: Message = {
            id: streamId,
            role: "assistant",
            content: partial,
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

      const finalReply: Message =
        controller.signal.aborted && lastPartial
          ? { ...reply, id: streamId, content: lastPartial }
          : reply;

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

  const pinnedConvs = conversations.filter((c) => c.pinned);
  const recentConvs = conversations.filter((c) => !c.pinned);

  return (
    <div className="flex h-full w-full bg-canvas text-ink">
      {/* Left Sidebar (warm Everforest sand) */}
      {sidebarOpen && (
        <aside className="flex w-60 shrink-0 flex-col border-r border-line/80 bg-sidebar px-2.5 py-2.5">
          {/* Primary Action */}
          <button
            type="button"
            onClick={handleNewChat}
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
          </nav>

          {/* Scrollable Sections */}
          <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-0.5">
            {pinnedConvs.length > 0 && (
              <section>
                <div className="mb-1 px-2 text-[11px] font-medium text-ink-subtle">Pinned</div>
                <div className="space-y-0.5">
                  {pinnedConvs.map((conv) => (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => {
                        setView("chat");
                        setActiveConvId(conv.id);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition ${
                        view === "chat" && conv.id === activeConvId
                          ? "bg-hover font-medium text-ink-strong"
                          : "text-ink hover:bg-hover/70"
                      }`}
                    >
                      <span className="truncate">{conv.title}</span>
                      <span className="shrink-0 text-[11px] text-ink-subtle">
                        {relativeTime(conv.updated_at)}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section>
              <div className="mb-1 flex items-center justify-between px-2">
                <span className="text-[11px] font-medium text-ink-subtle">Organizations</span>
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

              {addingOrg && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const n = newOrgName.trim();
                    if (!n) return;
                    const newOrgId = uid();
                    const execTeamId = uid();
                    const ceoId = uid();
                    const created: Organization = {
                      id: newOrgId,
                      name: n,
                      mainAgentId: ceoId,
                      teams: [
                        {
                          id: execTeamId,
                          name: "Executive",
                          preset: "executive",
                          connectedTeams: [],
                          members: [
                            {
                              id: ceoId,
                              name: "Aria",
                              role: "CEO",
                              goal: `Coordinate all teams and goals for ${n}.`,
                              enabled: true,
                              connectedTo: [],
                            },
                          ],
                        },
                      ],
                    };
                    setOrgs((prev) => [...prev, created]);
                    setActiveOrgId(newOrgId);
                    setActiveTeamId(execTeamId);
                    setExpandedOrgIds((prev) => [...prev, newOrgId]);
                    setExpandedTeamIds((prev) => [...prev, execTeamId]);
                    setNewOrgName("");
                    setAddingOrg(false);
                    setView("team");
                  }}
                  className="mb-1.5 space-y-1.5 rounded-lg border border-line bg-card/80 p-2"
                >
                  <input
                    value={newOrgName}
                    onChange={(e) => setNewOrgName(e.target.value)}
                    placeholder="Organization name"
                    className="w-full rounded-md border border-line bg-canvas px-2 py-1 text-[11px] text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                    autoFocus
                  />
                  <div className="flex justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => setAddingOrg(false)}
                      className="rounded px-2 py-0.5 text-[10px] text-ink-muted hover:bg-hover"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded bg-accent px-2 py-0.5 text-[10px] font-medium text-accent-fg"
                    >
                      Create
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-0.5">
                {orgs.map((org) => {
                  const orgOpen = expandedOrgIds.includes(org.id);
                  const isActiveOrg = view === "team" && org.id === activeOrgId;
                  return (
                    <div key={org.id}>
                      <div
                        className={`flex items-center gap-1 rounded-lg px-1.5 py-1 text-[13px] transition ${
                          isActiveOrg
                            ? "bg-hover font-medium text-ink-strong"
                            : "text-ink hover:bg-hover/70 hover:text-ink-strong"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedOrgIds((prev) =>
                              prev.includes(org.id)
                                ? prev.filter((x) => x !== org.id)
                                : [...prev, org.id]
                            )
                          }
                          className="rounded p-0.5 text-ink-subtle hover:text-ink-strong"
                          aria-label="Toggle organization"
                        >
                          {orgOpen ? (
                            <ChevronDown className="h-3 w-3" />
                          ) : (
                            <ChevronRight className="h-3 w-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveOrgId(org.id);
                            if (org.teams[0]) setActiveTeamId(org.id === activeOrgId ? activeTeamId : org.teams[0].id);
                            setView("team");
                          }}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-accent" />
                          <span className="truncate">{org.name}</span>
                        </button>
                      </div>

                      {orgOpen && (
                        <div className="ml-4 mt-0.5 space-y-0.5 border-l border-line/70 pl-2">
                          {org.teams.map((t) => {
                            const teamOpen = expandedTeamIds.includes(t.id);
                            const isActiveTeam = isActiveOrg && t.id === activeTeamId;
                            return (
                              <div key={t.id}>
                                <div
                                  className={`flex items-center gap-1 rounded-md px-1 py-1 text-[12px] transition ${
                                    isActiveTeam
                                      ? "bg-accent-soft font-medium text-ink-strong"
                                      : "text-ink-muted hover:bg-hover/70 hover:text-ink-strong"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedTeamIds((prev) =>
                                        prev.includes(t.id)
                                          ? prev.filter((x) => x !== t.id)
                                          : [...prev, t.id]
                                      )
                                    }
                                    className="rounded p-0.5 text-ink-subtle hover:text-ink-strong"
                                    aria-label="Toggle team"
                                  >
                                    {teamOpen ? (
                                      <ChevronDown className="h-2.5 w-2.5" />
                                    ) : (
                                      <ChevronRight className="h-2.5 w-2.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveOrgId(org.id);
                                      setActiveTeamId(t.id);
                                      setView("team");
                                    }}
                                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                                  >
                                    <Users className="h-3 w-3 shrink-0 text-ink-subtle" />
                                    <span className="truncate">{t.name}</span>
                                  </button>
                                </div>

                                {teamOpen && (
                                  <div className="ml-4 space-y-0.5 border-l border-line/50 pl-2">
                                    {t.members.map((m) => (
                                      <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => {
                                          setActiveOrgId(org.id);
                                          setActiveTeamId(t.id);
                                          setView("team");
                                        }}
                                        className="flex w-full items-center justify-between gap-1 rounded px-1.5 py-0.5 text-left text-[11px] text-ink-muted hover:bg-hover/60 hover:text-ink-strong"
                                      >
                                        <span className="truncate">
                                          {m.name} · {m.role}
                                        </span>
                                        {org.mainAgentId === m.id && (
                                          <span className="shrink-0 rounded bg-accent px-1 text-[8px] font-bold uppercase text-accent-fg">
                                            Main
                                          </span>
                                        )}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section>
              <div className="mb-1 flex items-center justify-between px-2">
                <span className="text-[11px] font-medium text-ink-subtle">Projects</span>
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
              {addingProject && (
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
                  className="mb-1.5 space-y-1.5 rounded-lg border border-line bg-card/80 p-2"
                >
                  <input
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="Project name"
                    className="w-full rounded-md border border-line bg-canvas px-2 py-1 text-[11px] text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                    autoFocus
                  />
                  <input
                    value={newProjectPath}
                    onChange={(e) => setNewProjectPath(e.target.value)}
                    placeholder="/path/to/project"
                    className="w-full rounded-md border border-line bg-canvas px-2 py-1 font-mono text-[10px] text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                  <div className="flex justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => setAddingProject(false)}
                      className="rounded px-2 py-0.5 text-[10px] text-ink-muted hover:bg-hover"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded bg-accent px-2 py-0.5 text-[10px] font-medium text-accent-fg"
                    >
                      Add
                    </button>
                  </div>
                </form>
              )}
              <div className="space-y-0.5">
                {projects.map((proj) => (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => setWorkspacePath(proj.path)}
                    title={proj.path}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition ${
                      proj.path === workspacePath
                        ? "bg-hover font-medium text-ink-strong"
                        : "text-ink hover:bg-hover/70 hover:text-ink-strong"
                    }`}
                  >
                    <Folder className="h-4 w-4 shrink-0 text-ink-muted" />
                    <span className="truncate">{proj.name}</span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <div className="mb-1 flex items-center justify-between px-2">
                <span className="text-[11px] font-medium text-ink-subtle">Conversations</span>
                <button
                  type="button"
                  onClick={handleNewChat}
                  className="rounded p-0.5 text-ink-subtle hover:bg-hover hover:text-ink-strong"
                  aria-label="New conversation"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              {recentConvs.length === 0 ? (
                <p className="px-2 py-1 text-xs text-ink-subtle">No conversations yet</p>
              ) : (
                <div className="space-y-0.5">
                  {recentConvs.map((conv) => (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => {
                        setView("chat");
                        setActiveConvId(conv.id);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition ${
                        view === "chat" && conv.id === activeConvId
                          ? "bg-hover font-medium text-ink-strong"
                          : "text-ink hover:bg-hover/70"
                      }`}
                    >
                      <span className="truncate">{conv.title}</span>
                      <span className="shrink-0 text-[11px] text-ink-subtle">
                        {relativeTime(conv.updated_at)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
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
      )}

      {/* Main Column */}
      <main className="flex min-w-0 flex-1 flex-col bg-canvas">
        {/* Top Bar */}
        <header className="flex h-11 shrink-0 items-center justify-between border-b border-line/60 bg-sidebar/50 px-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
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
              onClick={() => openSettings("general")}
              className="hidden rounded-md p-1.5 text-ink-subtle transition hover:bg-hover hover:text-ink-strong sm:inline-flex"
              aria-label="Search"
            >
              <Search className="h-3.5 w-3.5" />
            </button>

            <div className="ml-2 flex min-w-0 items-center gap-1.5 truncate text-[13px]">
              <span className="text-ink-muted">{projectLabel}</span>
              <span className="text-ink-subtle">/</span>
              <span className="truncate font-medium text-ink-strong">
                {view === "plugins"
                  ? "Plugins"
                  : view === "automations"
                    ? "Automations"
                    : activeConv?.title ?? "Electron AI Harness"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1">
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
              onClick={() => setInspectorOpen((v) => !v)}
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
        ) : view === "team" ? (
          (() => {
            const currentOrg = orgs.find((o) => o.id === activeOrgId) ?? orgs[0];
            return (
              <TeamView
                organization={currentOrg}
                activeTeamId={activeTeamId}
                messages={teamMessages}
                activeModel={activeModel}
                workspacePath={workspacePath}
                mode={mode}
                canDeleteOrg={orgs.length > 1}
                onSelectTeam={setActiveTeamId}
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
            onToggle={(id) =>
              setAutomations((prev) =>
                prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
              )
            }
            onCreate={({ name, schedule, prompt }) =>
              setAutomations((prev) => [
                {
                  id: uid(),
                  name,
                  schedule,
                  prompt,
                  enabled: true,
                  lastRun: "Never",
                },
                ...prev,
              ])
            }
            onRunNow={(item) => {
              setAutomations((prev) =>
                prev.map((a) =>
                  a.id === item.id ? { ...a, lastRun: "Just now" } : a
                )
              );
              setActiveConvId(null);
              void handleSend(item.prompt);
            }}
            onDelete={(id) =>
              setAutomations((prev) => prev.filter((a) => a.id !== id))
            }
          />
        ) : (
          <>
            {/* Conversation Stream */}
            <div className="flex-1 overflow-y-auto px-6 py-8">
              <div className="mx-auto max-w-3xl space-y-6">
                {!activeConv || activeConv.messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center pt-20 text-center">
                    <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-card text-accent shadow-sm">
                      <Sparkles className="h-5 w-5" />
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
                    {activeConv.messages.map((msg) => (
                      <MessageRow
                        key={msg.id}
                        message={msg}
                        showStepsVerbose={settings.conversationSteps === "verbose"}
                      />
                    ))}
                    {busy && (
                      <div className="flex items-center gap-2 text-xs text-ink-muted">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
                        Thinking...
                      </div>
                    )}
                  </>
                )}
                <div ref={bottomRef} />
              </div>
            </div>

            {/* Minimal Floating Composer */}
            <div className="px-6 pb-5 pt-2">
              <div className="mx-auto max-w-3xl rounded-2xl border border-line bg-card/95 px-4 pb-2.5 pt-3 shadow-sm">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask anything, @ to mention, / for actions"
                  className="max-h-40 w-full resize-none bg-transparent text-[14px] text-ink-strong placeholder:text-ink-subtle focus:outline-none"
                />

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  {/* Left: + attach & model selector */}
                  <div className="relative flex items-center gap-1">
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        try {
                          const text = await file.text();
                          const snippet = text.length > 1500 ? `${text.slice(0, 1500)}\n…(truncated)` : text;
                          setInput((prev) =>
                            `${prev ? `${prev}\n\n` : ""}File: ${file.name}\n\`\`\`\n${snippet}\n\`\`\`\n`
                          );
                          inputRef.current?.focus();
                        } catch {
                          setInput((prev) => `${prev ? `${prev} ` : ""}@${file.name} `);
                        }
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
                          onClick={() => {
                            setAttachMenuOpen(false);
                            openSettings("environments");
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
                            setInput((prev) => `${prev}@`);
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
                            setInput((prev) => `${prev}/`);
                            inputRef.current?.focus();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-strong transition hover:bg-hover"
                        >
                          <SquarePen className="h-4 w-4 text-ink-muted" />
                          <span>Actions</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            setInspectorOpen(true);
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
                            setView("plugins");
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-strong transition hover:bg-hover"
                        >
                          <HardDrive className="h-4 w-4 text-ink-muted" />
                          <span>Drive</span>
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
                      className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-ink-strong transition hover:bg-hover"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-accent" />
                      <span>{activeModel.name}</span>
                      {activeModel.bundled && (
                        <span className="font-normal text-ink-muted">300M</span>
                      )}
                      <ChevronDown className="h-3 w-3 text-ink-subtle" />
                    </button>

                    {modelMenuOpen && (
                      <div className="absolute bottom-9 left-0 z-20 w-64 rounded-xl border border-line bg-card p-1.5 shadow-xl">
                        {models.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setActiveModelId(m.id);
                              setModelMenuOpen(false);
                            }}
                            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                              m.id === activeModel.id
                                ? "bg-accent-soft text-ink-strong"
                                : "text-ink hover:bg-hover"
                            }`}
                          >
                            {m.kind === "local_gguf" ? (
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
                        <div className="my-1 border-t border-line" />
                        <button
                          type="button"
                          onClick={() => {
                            setModelMenuOpen(false);
                            openSettings("models");
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-accent transition hover:bg-hover"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add or manage models
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Right: Mode selector, mic, circular send button */}
                  <div className="relative flex items-center gap-1.5">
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
                      className="rounded-lg p-1.5 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
                      aria-label="Voice input"
                    >
                      <Mic className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (busy) {
                          abortRef.current?.abort();
                          setBusy(false);
                        } else {
                          void handleSend();
                        }
                      }}
                      disabled={!busy && !input.trim()}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-fg shadow-sm transition hover:opacity-90 disabled:opacity-45"
                      aria-label={busy ? "Stop" : "Send"}
                    >
                      {busy ? (
                        <Square className="h-3 w-3 fill-current" />
                      ) : (
                        <ArrowUp className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {/* Right Side Panel (Review, Open File, Terminal, Browser, Side Question, Skills, Plugins) */}
      {inspectorOpen && (
        <RightPanel
          activeModel={activeModel}
          workspacePath={workspacePath}
          installedPluginsCount={installedPlugins.length}
          mode={mode}
          onOpenPlugins={() => setView("plugins")}
        />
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
        onWorkspaceChange={setWorkspacePath}
      />
    </div>
  );
}
