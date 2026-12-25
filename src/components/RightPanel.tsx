import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowUp,
  ChevronRight,
  FileCode2,
  FileDiff,
  Globe,
  MessageSquarePlus,
  Puzzle,
  Search,
  Sparkles,
  Terminal,
} from "lucide-react";
import { isTauriRuntime, sendTurn, uid } from "../bridge";
import {
  BUILTIN_SKILLS,
  loadEnabledSkillIds,
  saveEnabledSkillIds,
  type SkillCategory,
} from "../skills";
import type { AgentMode, Message, ModelProfile } from "../types";

export type RightTab = "home" | "review" | "file" | "terminal" | "browser" | "side" | "skills";

const SKILL_CATEGORIES: SkillCategory[] = ["Design & UX", "Architecture & Code", "Workflow"];

export const RightPanel: React.FC<{
  activeModel: ModelProfile;
  workspacePath: string;
  installedPluginsCount: number;
  mode: AgentMode;
  onOpenPlugins: () => void;
}> = ({ activeModel, workspacePath, installedPluginsCount, mode, onOpenPlugins }) => {
  const [tab, setTab] = useState<RightTab>("home");
  const [query, setQuery] = useState("");
  const [browserUrl, setBrowserUrl] = useState("https://ucdreams.com/electron-ai/playground/");
  const [sideInput, setSideInput] = useState("");
  const [sideMsgs, setSideMsgs] = useState<Message[]>([]);
  const [sideBusy, setSideBusy] = useState(false);
  const [enabledSkills, setEnabledSkills] = useState<string[]>(() => loadEnabledSkillIds());
  const [expandedSkillId, setExpandedSkillId] = useState<string | null>(null);

  const toggleSkill = (id: string) => {
    setEnabledSkills((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      saveEnabledSkillIds(next);
      return next;
    });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = query.trim();
    if (!val) return;
    if (/^https?:\/\//i.test(val) || /^localhost:\d+/i.test(val) || /\.[a-z]{2,}$/i.test(val)) {
      const normalized = /^https?:\/\//i.test(val) ? val : `https://${val}`;
      setBrowserUrl(normalized);
      setTab("browser");
    } else {
      setSideInput(val);
      setTab("side");
    }
  };

  const handleSideSend = async () => {
    const text = sideInput.trim();
    if (!text || sideBusy) return;
    const userMsg: Message = {
      id: uid(),
      role: "user",
      content: text,
      created_at: new Date().toISOString(),
    };
    const next = [...sideMsgs, userMsg];
    setSideMsgs(next);
    setSideInput("");
    setSideBusy(true);
    try {
      const reply = await sendTurn({
        model: activeModel,
        workspacePath,
        history: next,
        mode,
      });
      setSideMsgs([...next, reply]);
    } catch (err) {
      setSideMsgs([
        ...next,
        {
          id: uid(),
          role: "assistant",
          content: err instanceof Error ? err.message : "Side question failed.",
          created_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setSideBusy(false);
    }
  };

  const items: Array<{ id: RightTab | "plugins"; label: string; icon: React.ReactNode; arrow?: boolean }> = [
    { id: "review", label: "Review", icon: <FileDiff className="h-4 w-4 text-ink-muted" /> },
    { id: "file", label: "Open File", icon: <FileCode2 className="h-4 w-4 text-ink-muted" /> },
    { id: "terminal", label: "Terminal", icon: <Terminal className="h-4 w-4 text-ink-muted" /> },
    { id: "browser", label: "Browser", icon: <Globe className="h-4 w-4 text-ink-muted" /> },
    { id: "side", label: "Side Question", icon: <MessageSquarePlus className="h-4 w-4 text-ink-muted" /> },
    { id: "skills", label: "Skills", icon: <Sparkles className="h-4 w-4 text-ink-muted" /> },
    { id: "plugins", label: "Plugins", icon: <Puzzle className="h-4 w-4 text-ink-muted" />, arrow: true },
  ];

  const q = query.trim().toLowerCase();
  const visibleItems = q
    ? items.filter((it) => it.label.toLowerCase().includes(q))
    : items;

  return (
    <aside className="hidden w-80 shrink-0 flex-col border-l border-line/80 bg-canvas lg:flex">
      {tab === "home" ? (
        <div className="flex flex-1 flex-col overflow-y-auto p-4">
          <form onSubmit={handleSearchSubmit} className="mb-3">
            <div className="flex items-center gap-2 rounded-full border border-line bg-card/85 px-3 py-1.5 shadow-sm focus-within:border-accent">
              <Search className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search or enter a URL"
                className="w-full bg-transparent text-xs text-ink-strong placeholder:text-ink-subtle focus:outline-none"
              />
            </div>
          </form>

          <nav className="space-y-0.5">
            {visibleItems.map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={() => (it.id === "plugins" ? onOpenPlugins() : setTab(it.id))}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-ink transition hover:bg-hover hover:text-ink-strong"
              >
                <span className="flex items-center gap-2.5">
                  {it.icon}
                  {it.label}
                </span>
                {it.arrow && <ChevronRight className="h-3.5 w-3.5 text-ink-subtle" />}
              </button>
            ))}
          </nav>

          <div className="mt-6 border-t border-line/70 pt-4 text-xs">
            <div className="mb-2 text-[11px] font-medium text-ink-subtle">Runtime</div>
            <div className="space-y-2 rounded-xl border border-line/70 bg-card/60 p-3">
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Shell</span>
                <span className="font-medium text-ink-strong">
                  {isTauriRuntime() ? "Tauri 2 (Rust)" : "Browser Preview"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Model</span>
                <span className="font-medium text-ink-strong">{activeModel.name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Plugins</span>
                <span className="font-medium text-ink-strong">{installedPluginsCount} active</span>
              </div>
              <div className="truncate font-mono text-[10px] text-ink-subtle" title={workspacePath}>
                {workspacePath}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line/80 px-3 py-2">
            <button
              type="button"
              onClick={() => setTab("home")}
              className="rounded-md p-1 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
              aria-label="Back to panel menu"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <span className="text-xs font-semibold capitalize text-ink-strong">
              {tab === "side" ? "Side Question" : tab === "file" ? "Open File" : tab}
            </span>
          </div>

          {tab === "review" && (
            <div className="p-4 text-xs text-ink-muted">
              No pending file diffs yet. Edits made via <code className="font-mono text-ink-strong">edit_file</code> or{" "}
              <code className="font-mono text-ink-strong">write_file</code> appear here for review.
            </div>
          )}

          {tab === "file" && (
            <div className="p-4 text-xs text-ink-muted">
              Workspace root: <div className="mt-1 truncate font-mono text-ink-strong">{workspacePath}</div>
              <p className="mt-3">Run inside the Tauri desktop shell to browse and preview local files directly.</p>
            </div>
          )}

          {tab === "terminal" && (
            <div className="flex-1 overflow-auto bg-sidebar/50 p-3 font-mono text-[11px] text-ink-strong">
              <div className="text-ink-subtle">$ electron-harness ready</div>
              <div className="mt-1 text-ink-muted">Use run_command in Tauri mode to stream build &amp; test output here.</div>
            </div>
          )}

          {tab === "browser" && (
            <div className="flex flex-1 flex-col overflow-hidden">
              <div className="border-b border-line/70 p-2">
                <input
                  value={browserUrl}
                  onChange={(e) => setBrowserUrl(e.target.value)}
                  className="w-full rounded-lg border border-line bg-card px-2.5 py-1 text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                  placeholder="https://..."
                />
              </div>
              <iframe
                src={browserUrl}
                title="Electron Preview Browser"
                className="flex-1 border-0 bg-white"
              />
            </div>
          )}

          {tab === "skills" && (
            <div className="flex-1 space-y-4 overflow-y-auto p-3">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[11px] font-medium text-ink-muted">
                  {enabledSkills.length}/{BUILTIN_SKILLS.length} active
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const allIds = BUILTIN_SKILLS.map((s) => s.id);
                    const next = enabledSkills.length === allIds.length ? [] : allIds;
                    setEnabledSkills(next);
                    saveEnabledSkillIds(next);
                  }}
                  className="text-[11px] font-medium text-accent hover:underline"
                >
                  {enabledSkills.length === BUILTIN_SKILLS.length ? "Disable all" : "Enable all"}
                </button>
              </div>
              {SKILL_CATEGORIES.map((category) => (
                <div key={category} className="space-y-2">
                  <div className="px-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                    {category}
                  </div>
                  {BUILTIN_SKILLS.filter((s) => s.category === category).map((s) => {
                    const isOn = enabledSkills.includes(s.id);
                    const isExpanded = expandedSkillId === s.id;
                    return (
                      <div
                        key={s.id}
                        className={`rounded-xl border p-3 transition ${
                          isOn
                            ? "border-line/90 bg-card/80"
                            : "border-line/50 bg-card/40 opacity-70"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedSkillId(isExpanded ? null : s.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="text-xs font-semibold text-ink-strong">{s.name}</div>
                            <div className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                              {s.desc}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSkill(s.id)}
                            aria-label={`Toggle ${s.name}`}
                            className={`mt-0.5 h-4 w-7 shrink-0 rounded-full p-0.5 transition ${
                              isOn ? "bg-accent" : "bg-line"
                            }`}
                          >
                            <span
                              className={`block h-3 w-3 rounded-full bg-card shadow-sm transition-transform ${
                                isOn ? "translate-x-3" : "translate-x-0"
                              }`}
                            />
                          </button>
                        </div>
                        {isExpanded && (
                          <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-line/60 bg-canvas p-2 font-mono text-[10px] leading-relaxed text-ink">
                            {s.content}
                          </pre>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
              <p className="px-1 pt-1 text-[11px] text-ink-subtle">
                Add custom rules in <code className="font-mono">.electron/lessons.md</code> or{" "}
                <code className="font-mono">.electron/skills/*.md</code>.
              </p>
            </div>
          )}

          {tab === "side" && (
            <div className="flex flex-1 flex-col overflow-hidden">
              <div className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
                {sideMsgs.length === 0 && (
                  <p className="text-ink-subtle">Ask a quick side question without polluting your main thread.</p>
                )}
                {sideMsgs.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl px-3 py-2 ${
                      m.role === "user"
                        ? "ml-6 bg-card border border-line text-ink-strong"
                        : "bg-sidebar/60 text-ink-strong"
                    }`}
                  >
                    {m.content}
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-1.5 border-t border-line/80 p-2">
                <input
                  value={sideInput}
                  onChange={(e) => setSideInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void handleSideSend()}
                  placeholder="Quick question…"
                  className="flex-1 rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleSideSend()}
                  disabled={sideBusy || !sideInput.trim()}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-accent-fg disabled:opacity-45"
                  aria-label="Send side question"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
