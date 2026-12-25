import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ChevronDown,
  Cpu,
  FolderOpen,
  Globe,
  MessageSquare,
  PanelLeft,
  PanelRight,
  Plus,
  Settings2,
  Square,
  Zap,
} from "lucide-react";
import {
  BUNDLED_MODEL,
  type AgentMode,
  type Conversation,
  type Message,
  type ModelProfile,
} from "./types";
import { isTauriRuntime, sendTurn, uid } from "./bridge";
import { MessageRow } from "./components/MessageRow";
import { ModelModal } from "./components/ModelModal";

const STORAGE_MODELS = "eai_harness_models_v1";
const STORAGE_CONVS = "eai_harness_conversations_v1";
const STORAGE_WORKSPACE = "eai_harness_workspace_v1";

const STARTERS = [
  "Inspect this project and summarize its structure",
  "Plan a clean feature implementation step by step",
  "Review my latest changes for bugs or edge cases",
];

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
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
  const [mode, setMode] = useState<AgentMode>("agent");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const activeModel = models.find((m) => m.id === activeModelId) ?? BUNDLED_MODEL;
  const activeConv = conversations.find((c) => c.id === activeConvId) ?? null;

  useEffect(() => {
    localStorage.setItem(STORAGE_MODELS, JSON.stringify(models));
  }, [models]);

  useEffect(() => {
    localStorage.setItem(STORAGE_CONVS, JSON.stringify(conversations));
  }, [conversations]);

  useEffect(() => {
    localStorage.setItem(STORAGE_WORKSPACE, JSON.stringify(workspacePath));
  }, [workspacePath]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConv?.messages.length, busy]);

  const handleNewChat = () => {
    setActiveConvId(null);
    setInput("");
    inputRef.current?.focus();
  };

  const handleSend = async (preset?: string) => {
    const text = (preset ?? input).trim();
    if (!text || busy) return;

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
        title: text.slice(0, 42),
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

    try {
      const reply = await sendTurn({
        model: activeModel,
        workspacePath,
        history: nextHistory,
        mode,
      });

      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: [...nextHistory, reply],
                updated_at: new Date().toISOString(),
              }
            : c
        )
      );
    } catch (err) {
      const errorMsg: Message = {
        id: uid(),
        role: "assistant",
        content: `Error: ${err instanceof Error ? err.message : String(err)}`,
        created_at: new Date().toISOString(),
      };
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: [...nextHistory, errorMsg],
                updated_at: new Date().toISOString(),
              }
            : c
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="flex h-full w-full bg-surface text-ink">
      {/* Left Sidebar */}
      {sidebarOpen && (
        <aside className="flex w-64 shrink-0 flex-col border-r border-surface-border bg-surface-elevated">
          <div className="flex items-center justify-between px-4 py-3.5">
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-md bg-accent-soft text-accent">
                <Zap className="h-3.5 w-3.5" />
              </div>
              <span className="text-[13px] font-semibold tracking-tight text-ink">
                Electron AI
              </span>
            </div>
            <button
              onClick={handleNewChat}
              className="rounded-lg p-1.5 text-ink-muted transition hover:bg-surface-hover hover:text-ink"
              title="New chat"
              aria-label="New chat"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="px-3 pb-2">
            <button
              onClick={() => setSettingsOpen(true)}
              className="flex w-full items-center gap-2 rounded-lg border border-surface-border bg-surface px-2.5 py-1.5 text-left text-xs text-ink-muted transition hover:border-ink-subtle hover:text-ink"
            >
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
              <span className="truncate font-mono text-[11px]">{workspacePath}</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-1">
            {conversations.length === 0 ? (
              <p className="px-2.5 py-4 text-xs text-ink-subtle">No conversations yet.</p>
            ) : (
              <div className="space-y-0.5">
                {conversations.map((conv) => (
                  <button
                    key={conv.id}
                    onClick={() => setActiveConvId(conv.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                      conv.id === activeConvId
                        ? "bg-surface-hover text-ink"
                        : "text-ink-muted hover:bg-surface-hover/60 hover:text-ink"
                    }`}
                  >
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                    <span className="truncate">{conv.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-surface-border p-2.5">
            <button
              onClick={() => setSettingsOpen(true)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-ink-muted transition hover:bg-surface-hover hover:text-ink"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Models & Settings</span>
            </button>
          </div>
        </aside>
      )}

      {/* Main Column */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-surface-border/80 px-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSidebarOpen((v) => !v)}
              className="rounded-lg p-1.5 text-ink-muted transition hover:bg-surface-hover hover:text-ink"
              aria-label="Toggle sidebar"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <span className="truncate text-xs font-medium text-ink-muted">
              {activeConv?.title ?? "Electron AI Harness"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setSettingsOpen(true)}
              className="flex items-center gap-1.5 rounded-full border border-surface-border bg-surface-elevated px-2.5 py-1 text-[11px] text-ink-muted transition hover:text-ink"
            >
              {activeModel.kind === "local_gguf" ? (
                <Cpu className="h-3 w-3 text-accent" />
              ) : (
                <Globe className="h-3 w-3" />
              )}
              <span>{activeModel.name}</span>
            </button>
            <button
              onClick={() => setInspectorOpen((v) => !v)}
              className="rounded-lg p-1.5 text-ink-muted transition hover:bg-surface-hover hover:text-ink"
              aria-label="Toggle inspector"
            >
              <PanelRight className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Stream */}
        <div className="flex-1 overflow-y-auto px-6 py-8">
          <div className="mx-auto max-w-3xl space-y-6">
            {!activeConv || activeConv.messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center pt-20 text-center">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl border border-surface-border bg-surface-elevated text-accent">
                  <Zap className="h-5 w-5" />
                </div>
                <h1 className="text-xl font-semibold tracking-tight text-ink">
                  What are we building?
                </h1>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ink-subtle">
                  Powered by <span className="text-ink-muted">{activeModel.name}</span>
                  {activeModel.bundled ? " (built-in 300M local model)" : ""}. Swap models anytime.
                </p>

                <div className="mt-8 grid w-full max-w-xl gap-2">
                  {STARTERS.map((starter) => (
                    <button
                      key={starter}
                      onClick={() => void handleSend(starter)}
                      className="rounded-xl border border-surface-border bg-surface-elevated/70 px-4 py-2.5 text-left text-xs text-ink-muted transition hover:border-ink-subtle hover:bg-surface-hover hover:text-ink"
                    >
                      {starter}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {activeConv.messages.map((msg) => (
                  <MessageRow key={msg.id} message={msg} />
                ))}
                {busy && (
                  <div className="flex items-center gap-2 text-xs text-ink-subtle">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
                    Thinking...
                  </div>
                )}
              </>
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Floating Composer */}
        <div className="px-6 pb-5 pt-2">
          <div className="mx-auto max-w-3xl rounded-2xl border border-surface-border bg-surface-elevated p-3 shadow-lg">
            <textarea
              ref={inputRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Ask ${activeModel.name}...`}
              className="w-full resize-none bg-transparent text-[14px] text-ink placeholder:text-ink-subtle focus:outline-none"
            />

            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="relative flex items-center gap-1.5">
                {/* Model picker */}
                <button
                  onClick={() => setModelMenuOpen((v) => !v)}
                  className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-ink-muted transition hover:bg-surface-hover hover:text-ink"
                >
                  {activeModel.kind === "local_gguf" ? (
                    <Cpu className="h-3.5 w-3.5 text-accent" />
                  ) : (
                    <Globe className="h-3.5 w-3.5" />
                  )}
                  <span>{activeModel.name}</span>
                  <ChevronDown className="h-3 w-3 text-ink-subtle" />
                </button>

                {modelMenuOpen && (
                  <div className="absolute bottom-9 left-0 z-20 w-64 rounded-xl border border-surface-border bg-surface-elevated p-1.5 shadow-xl">
                    {models.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => {
                          setActiveModelId(m.id);
                          setModelMenuOpen(false);
                        }}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                          m.id === activeModel.id
                            ? "bg-accent-soft text-ink"
                            : "text-ink-muted hover:bg-surface-hover hover:text-ink"
                        }`}
                      >
                        {m.kind === "local_gguf" ? (
                          <Cpu className="h-3.5 w-3.5 shrink-0 text-accent" />
                        ) : (
                          <Globe className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium">{m.name}</div>
                          <div className="truncate text-[10px] text-ink-subtle">
                            {m.subtitle}
                          </div>
                        </div>
                      </button>
                    ))}
                    <div className="my-1 border-t border-surface-border" />
                    <button
                      onClick={() => {
                        setModelMenuOpen(false);
                        setSettingsOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-accent transition hover:bg-surface-hover"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add or manage models
                    </button>
                  </div>
                )}

                {/* Mode pill */}
                <button
                  onClick={() => setMode((m) => (m === "agent" ? "chat" : "agent"))}
                  className="rounded-lg border border-surface-border bg-surface px-2 py-1 text-[11px] text-ink-muted transition hover:text-ink"
                  title="Switch between Agent and Chat mode"
                >
                  {mode === "agent" ? "Agent" : "Chat"}
                </button>
              </div>

              <button
                onClick={() => (busy ? setBusy(false) : void handleSend())}
                disabled={!busy && !input.trim()}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-surface transition hover:opacity-90 disabled:bg-surface-hover disabled:text-ink-subtle"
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
      </main>

      {/* Right Inspector */}
      {inspectorOpen && (
        <aside className="hidden w-72 shrink-0 flex-col border-l border-surface-border bg-surface-elevated p-4 lg:flex">
          <h2 className="text-xs font-semibold text-ink">Session Inspector</h2>
          <div className="mt-4 space-y-4 text-xs">
            <div>
              <div className="text-[11px] text-ink-subtle">Runtime</div>
              <div className="mt-1 text-ink">
                {isTauriRuntime() ? "Tauri 2 Desktop (Rust core)" : "Browser UI"}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-ink-subtle">Active Model</div>
              <div className="mt-1 font-medium text-ink">{activeModel.name}</div>
              <div className="text-[11px] text-ink-subtle">{activeModel.subtitle}</div>
            </div>
            <div>
              <div className="text-[11px] text-ink-subtle">Workspace</div>
              <div className="mt-1 truncate font-mono text-[11px] text-ink-muted">
                {workspacePath}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-ink-subtle">Mode</div>
              <div className="mt-1 capitalize text-ink">{mode}</div>
            </div>
          </div>
        </aside>
      )}

      <ModelModal
        open={settingsOpen}
        models={models}
        activeModelId={activeModel.id}
        workspacePath={workspacePath}
        onClose={() => setSettingsOpen(false)}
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
