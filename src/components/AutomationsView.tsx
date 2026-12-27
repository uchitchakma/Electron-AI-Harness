import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cpu,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
  AlertCircle,
} from "lucide-react";
import type { AutomationItem, ModelProfile } from "../types";

const DAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const DAILY_PRESETS: Record<number, string[]> = {
  1: ["09:00"],
  2: ["09:00", "21:00"],
  3: ["09:00", "14:00", "20:00"],
  4: ["09:00", "13:00", "17:00", "21:00"],
};

function fmtTime12(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatScheduleSummary(item: Partial<AutomationItem>): string {
  const freq = item.frequency ?? "daily";
  if (freq === "daily") {
    const times = (item.dailyTimes && item.dailyTimes.length > 0 ? item.dailyTimes : ["09:00"])
      .slice()
      .sort()
      .map(fmtTime12);
    if (times.length === 1) return `Daily at ${times[0]}`;
    if (times.length === 2) return `Daily at ${times[0]} and ${times[1]}`;
    return `Daily at ${times.slice(0, -1).join(", ")} and ${times[times.length - 1]}`;
  }
  if (freq === "weekly") {
    const days = (
      item.weeklyDays && item.weeklyDays.length > 0
        ? item.weeklyDays
        : [item.weeklyDay ?? 5]
    )
      .slice()
      .sort((a, b) => a - b);
    const timeStr = fmtTime12(item.weeklyTime || "17:00");
    if (days.length === 7) return `Daily at ${timeStr}`;
    if (days.length === 1) return `${DAY_NAMES[days[0]] ?? "Fridays"} at ${timeStr}`;
    const labels = days.map((d) => DAY_SHORT[d] ?? "?");
    return `${labels.slice(0, -1).join(", ")} & ${labels[labels.length - 1]} at ${timeStr}`;
  }
  const mins = Math.max(1, item.intervalMinutes ?? 60);
  if (mins % 60 === 0) {
    const hrs = mins / 60;
    return hrs === 1 ? "Every hour" : `Every ${hrs} hours`;
  }
  return `Every ${mins} min`;
}

export function computeNextRunLabel(item: AutomationItem, now = new Date()): string {
  if (!item.enabled) return "—";
  const freq = item.frequency ?? "daily";
  if (freq === "daily") {
    const sorted = (item.dailyTimes && item.dailyTimes.length > 0 ? item.dailyTimes : ["09:00"])
      .slice()
      .sort();
    for (const t of sorted) {
      const [h, m] = t.split(":").map(Number);
      const cand = new Date(now);
      cand.setHours(h, m, 0, 0);
      if (cand.getTime() > now.getTime()) return `Today ${fmtTime12(t)}`;
    }
    return `Tomorrow ${fmtTime12(sorted[0])}`;
  }
  if (freq === "weekly") {
    const days = (
      item.weeklyDays && item.weeklyDays.length > 0
        ? item.weeklyDays
        : [item.weeklyDay ?? 5]
    )
      .slice()
      .sort((a, b) => a - b);
    const t = item.weeklyTime || "17:00";
    const [h, m] = t.split(":").map(Number);
    let bestDelta = 999;
    let bestDay = days[0];
    for (const targetDay of days) {
      let delta = (targetDay - now.getDay() + 7) % 7;
      const cand = new Date(now);
      cand.setDate(now.getDate() + delta);
      cand.setHours(h, m, 0, 0);
      if (cand.getTime() <= now.getTime()) delta += 7;
      if (delta < bestDelta) {
        bestDelta = delta;
        bestDay = targetDay;
      }
    }
    if (bestDelta === 0) return `Today ${fmtTime12(t)}`;
    if (bestDelta === 1) return `Tomorrow ${fmtTime12(t)}`;
    return `${DAY_NAMES[bestDay].replace(/s$/, "")} ${fmtTime12(t)}`;
  }
  const mins = Math.max(1, item.intervalMinutes ?? 60);
  const base = item.lastRunAt ?? now.getTime();
  const next = new Date(base + mins * 60_000);
  if (next.getTime() <= now.getTime()) return "Soon";
  const hh = String(next.getHours()).padStart(2, "0");
  const mm = String(next.getMinutes()).padStart(2, "0");
  return `Today ${fmtTime12(`${hh}:${mm}`)}`;
}

/** Checks whether an automation is due RIGHT NOW and returns a unique slot key so it fires once. */
export function getDueSlotKey(item: AutomationItem, now = new Date()): string | null {
  if (!item.enabled) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  const dateKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const freq = item.frequency ?? "daily";

  if (freq === "daily") {
    const times = item.dailyTimes && item.dailyTimes.length > 0 ? item.dailyTimes : ["09:00"];
    if (!times.includes(hhmm)) return null;
    const slot = `${dateKey}T${hhmm}`;
    return item.lastTriggeredSlot === slot ? null : slot;
  }
  if (freq === "weekly") {
    const days =
      item.weeklyDays && item.weeklyDays.length > 0
        ? item.weeklyDays
        : [item.weeklyDay ?? 5];
    const targetTime = item.weeklyTime || "17:00";
    if (!days.includes(now.getDay()) || hhmm !== targetTime) return null;
    const slot = `${dateKey}T${hhmm}`;
    return item.lastTriggeredSlot === slot ? null : slot;
  }
  const mins = Math.max(1, item.intervalMinutes ?? 60);
  const last = item.lastRunAt ?? 0;
  if (now.getTime() - last >= mins * 60_000) {
    const slot = `interval:${Math.floor(now.getTime() / (mins * 60_000))}`;
    return item.lastTriggeredSlot === slot ? null : slot;
  }
  return null;
}

function formatRunTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const isYest = d.toDateString() === yest.toDateString();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (sameDay) return `Today ${time}`;
  if (isYest) return `Yesterday ${time}`;
  return `${d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })} ${time}`;
}

interface AutomationsViewProps {
  automations: AutomationItem[];
  models: ModelProfile[];
  activeModelId: string;
  onToggle: (id: string) => void;
  onCreate: (item: Omit<AutomationItem, "id" | "lastRun" | "enabled" | "runs">) => void;
  onUpdate: (id: string, patch: Partial<AutomationItem>) => void;
  onRunNow: (item: AutomationItem) => void;
  onDelete: (id: string) => void;
  onOpenConv?: (convId: string) => void;
  onSetupInChat?: () => void;
}

export const AutomationsView: React.FC<AutomationsViewProps> = ({
  automations,
  models,
  activeModelId,
  onToggle,
  onCreate,
  onUpdate,
  onRunNow,
  onDelete,
  onOpenConv,
  onSetupInChat,
}) => {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create modal draft
  const [cName, setCName] = useState("");
  const [cFreq, setCFreq] = useState<"daily" | "weekly" | "interval">("daily");
  const [cDailyTimes, setCDailyTimes] = useState<string[]>(["09:00"]);
  const [cWeeklyDays, setCWeeklyDays] = useState<number[]>([1, 3, 5]);
  const [cWeeklyTime, setCWeeklyTime] = useState("17:00");
  const [cIntervalMins, setCIntervalMins] = useState(60);
  const [cModelId, setCModelId] = useState(activeModelId);
  const [cRunMode, setCRunMode] = useState<"new_chat" | "same_chat">("new_chat");
  const [cPrompt, setCPrompt] = useState("");

  // Detail view inline edit states
  const [editingSettings, setEditingSettings] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dTitle, setDTitle] = useState("");
  const [dFreq, setDFreq] = useState<"daily" | "weekly" | "interval">("daily");
  const [dDailyTimes, setDDailyTimes] = useState<string[]>(["09:00"]);
  const [dWeeklyDays, setDWeeklyDays] = useState<number[]>([1, 3, 5]);
  const [dWeeklyTime, setDWeeklyTime] = useState("17:00");
  const [dIntervalMins, setDIntervalMins] = useState(60);
  const [dModelId, setDModelId] = useState(activeModelId);
  const [dRunMode, setDRunMode] = useState<"new_chat" | "same_chat">("new_chat");
  const [dPrompt, setDPrompt] = useState("");

  const enabledModels = useMemo(() => models.filter((m) => m.enabled !== false), [models]);

  const selected = useMemo(
    () => automations.find((a) => a.id === selectedId) ?? null,
    [automations, selectedId]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return automations;
    return automations.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.prompt.toLowerCase().includes(q) ||
        a.schedule.toLowerCase().includes(q)
    );
  }, [automations, query]);

  const scheduledList = filtered.filter((a) => a.enabled);
  const pausedList = filtered.filter((a) => !a.enabled);

  const openDetail = (item: AutomationItem) => {
    setSelectedId(item.id);
    setEditingSettings(false);
    setEditingPrompt(false);
    setEditingTitle(false);
    setMenuOpen(false);
    setDTitle(item.name);
    setDFreq(item.frequency ?? "daily");
    setDDailyTimes(item.dailyTimes && item.dailyTimes.length > 0 ? item.dailyTimes : ["09:00"]);
    setDWeeklyDays(
      item.weeklyDays && item.weeklyDays.length > 0 ? item.weeklyDays : [item.weeklyDay ?? 5]
    );
    setDWeeklyTime(item.weeklyTime || "17:00");
    setDIntervalMins(item.intervalMinutes ?? 60);
    setDModelId(item.modelId || activeModelId);
    setDRunMode(item.runMode ?? "new_chat");
    setDPrompt(item.prompt);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cPrompt.trim()) return;
    const cleanTimes = cDailyTimes.filter(Boolean).sort();
    const draft = {
      frequency: cFreq,
      dailyTimes: cFreq === "daily" ? (cleanTimes.length > 0 ? cleanTimes : ["09:00"]) : undefined,
      weeklyDay: cFreq === "weekly" ? cWeeklyDays[0] ?? 5 : undefined,
      weeklyDays: cFreq === "weekly" ? (cWeeklyDays.length > 0 ? cWeeklyDays : [5]) : undefined,
      weeklyTime: cFreq === "weekly" ? cWeeklyTime : undefined,
      intervalMinutes: cFreq === "interval" ? Math.max(1, cIntervalMins) : undefined,
    };
    onCreate({
      name: cName.trim(),
      prompt: cPrompt.trim(),
      schedule: formatScheduleSummary(draft),
      modelId: cModelId || activeModelId,
      runMode: cRunMode,
      ...draft,
    });
    setCName("");
    setCPrompt("");
    setCDailyTimes(["09:00"]);
    setCreateOpen(false);
  };

  const saveDetailSettings = () => {
    if (!selected) return;
    const cleanTimes = dDailyTimes.filter(Boolean).sort();
    const draft = {
      frequency: dFreq,
      dailyTimes: dFreq === "daily" ? (cleanTimes.length > 0 ? cleanTimes : ["09:00"]) : undefined,
      weeklyDay: dFreq === "weekly" ? dWeeklyDays[0] ?? 5 : undefined,
      weeklyDays: dFreq === "weekly" ? (dWeeklyDays.length > 0 ? dWeeklyDays : [5]) : undefined,
      weeklyTime: dFreq === "weekly" ? dWeeklyTime : undefined,
      intervalMinutes: dFreq === "interval" ? Math.max(1, dIntervalMins) : undefined,
    };
    onUpdate(selected.id, {
      ...draft,
      schedule: formatScheduleSummary(draft),
      modelId: dModelId,
      runMode: dRunMode,
    });
    setEditingSettings(false);
  };

  const renderDailyTimesEditor = (
    times: string[],
    setTimes: React.Dispatch<React.SetStateAction<string[]>>
  ) => (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-ink-muted">Times per day:</span>
        {[1, 2, 3, 4].map((count) => (
          <button
            key={count}
            type="button"
            onClick={() => setTimes([...DAILY_PRESETS[count]])}
            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
              times.length === count
                ? "border-accent bg-accent-soft text-accent"
                : "border-line bg-canvas text-ink-muted hover:text-ink-strong"
            }`}
          >
            {count}× daily
          </button>
        ))}
        <button
          type="button"
          onClick={() => setTimes((prev) => [...prev, "12:00"])}
          className="inline-flex items-center gap-0.5 rounded-full border border-dashed border-line px-2 py-0.5 text-[10px] text-ink-muted hover:border-accent hover:text-accent"
        >
          <Plus className="h-2.5 w-2.5" />
          Add time
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {times.map((t, idx) => (
          <div
            key={idx}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-2 py-1"
          >
            <input
              type="time"
              value={t}
              onChange={(e) =>
                setTimes((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))
              }
              className="bg-transparent text-xs text-ink-strong focus:outline-none"
            />
            {times.length > 1 && (
              <button
                type="button"
                onClick={() => setTimes((prev) => prev.filter((_, i) => i !== idx))}
                className="text-ink-subtle hover:text-red-500"
                title="Remove time"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  // ── DETAIL VIEW (Antigravity-style) ──
  if (selected) {
    const modelName =
      models.find((m) => m.id === selected.modelId)?.name ??
      models.find((m) => m.id === activeModelId)?.name ??
      "Active Model";
    const runs = selected.runs ?? [];

    return (
      <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        <div className="mx-auto max-w-3xl space-y-5">
          {/* Breadcrumb */}
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink-strong"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Automations</span>
            <span className="text-ink-subtle">/</span>
            <span className="truncate font-medium text-ink-strong">{selected.name}</span>
          </button>

          {/* Header row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {editingTitle ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (dTitle.trim()) onUpdate(selected.id, { name: dTitle.trim() });
                    setEditingTitle(false);
                  }}
                  className="flex flex-1 items-center gap-2"
                >
                  <input
                    autoFocus
                    value={dTitle}
                    onChange={(e) => setDTitle(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-accent bg-card px-2.5 py-1 text-base font-semibold text-ink-strong focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-accent px-2.5 py-1 text-xs font-medium text-accent-fg"
                  >
                    Save
                  </button>
                </form>
              ) : (
                <>
                  <h1 className="truncate text-xl font-semibold text-ink-strong">{selected.name}</h1>
                  <button
                    type="button"
                    onClick={() => {
                      setDTitle(selected.name);
                      setEditingTitle(true);
                    }}
                    className="rounded p-1 text-ink-subtle hover:bg-hover hover:text-ink-strong"
                    title="Rename automation"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>

            <div className="relative flex shrink-0 items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={selected.enabled}
                onClick={() => onToggle(selected.id)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  selected.enabled ? "bg-accent" : "bg-line"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-card shadow transition-transform ${
                    selected.enabled ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-hover hover:text-ink-strong"
                aria-label="More options"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
              {menuOpen && (
                <div className="absolute right-16 top-9 z-20 w-40 rounded-xl border border-line bg-card p-1 shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onRunNow(selected);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-ink-strong hover:bg-hover"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Run Now
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onDelete(selected.id);
                      setSelectedId(null);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-red-500 hover:bg-hover"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => onRunNow(selected)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink-strong transition hover:border-accent hover:text-accent"
              >
                <Play className="h-3.5 w-3.5" />
                Run Now
              </button>
            </div>
          </div>

          {/* Settings summary card */}
          <div className="space-y-3">
            <div className="text-xs font-medium text-ink-muted">Settings</div>
            <button
              type="button"
              onClick={() => setEditingSettings((v) => !v)}
              className="grid w-full grid-cols-1 gap-3 rounded-xl border border-line bg-card/80 p-4 text-left transition hover:border-accent/60 sm:grid-cols-2"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-canvas text-ink-muted">
                  <Clock className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                    Schedule
                  </div>
                  <div className="truncate text-xs font-medium text-ink-strong">
                    {selected.schedule}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-canvas text-accent">
                    <Cpu className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                      Model
                    </div>
                    <div className="truncate text-xs font-medium text-ink-strong">
                      {modelName}
                    </div>
                  </div>
                </div>
                <ChevronRight
                  className={`h-4 w-4 shrink-0 text-ink-subtle transition ${editingSettings ? "rotate-90" : ""}`}
                />
              </div>
            </button>

            <div className="px-1 text-[11px] text-ink-muted">
              Next run: <strong className="text-ink-strong">{computeNextRunLabel(selected)}</strong>
            </div>

            {editingSettings && (
              <div className="space-y-4 rounded-xl border border-line bg-card/90 p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="w-16 text-ink-muted">Frequency</span>
                  <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5">
                    {(["daily", "weekly", "interval"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setDFreq(f)}
                        className={`rounded-md px-2.5 py-1 text-[11px] capitalize transition ${
                          dFreq === f
                            ? "bg-card font-medium text-ink-strong shadow-sm"
                            : "text-ink-muted hover:text-ink-strong"
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                {dFreq === "daily" && renderDailyTimesEditor(dDailyTimes, setDDailyTimes)}

                {dFreq === "weekly" && (
                  <div className="space-y-2 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      {DAY_SHORT.map((lbl, idx) => {
                        const active = dWeeklyDays.includes(idx);
                        return (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() =>
                              setDWeeklyDays((prev) =>
                                prev.includes(idx)
                                  ? prev.length > 1
                                    ? prev.filter((d) => d !== idx)
                                    : prev
                                  : [...prev, idx].sort((a, b) => a - b)
                              )
                            }
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                              active
                                ? "border-accent bg-accent-soft text-accent"
                                : "border-line bg-canvas text-ink-muted hover:text-ink-strong"
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-ink-muted">At</span>
                      <input
                        type="time"
                        value={dWeeklyTime}
                        onChange={(e) => setDWeeklyTime(e.target.value)}
                        className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-strong"
                      />
                    </div>
                  </div>
                )}

                {dFreq === "interval" && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-ink-muted">Every</span>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={dIntervalMins}
                      onChange={(e) => setDIntervalMins(Math.max(1, Number(e.target.value) || 1))}
                      className="w-20 rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-strong"
                    />
                    <span className="text-ink-muted">minutes</span>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs">
                    <span className="text-[11px] text-ink-muted">Model</span>
                    <select
                      value={dModelId}
                      onChange={(e) => setDModelId(e.target.value)}
                      className="w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-strong"
                    >
                      {enabledModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-[11px] text-ink-muted">Runs in</span>
                    <select
                      value={dRunMode}
                      onChange={(e) => setDRunMode(e.target.value as "new_chat" | "same_chat")}
                      className="w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-strong"
                    >
                      <option value="new_chat">New conversation each run</option>
                      <option value="same_chat">Continue same conversation</option>
                    </select>
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={saveDetailSettings}
                    className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg hover:opacity-90"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSettings(false)}
                    className="rounded-lg border border-line bg-canvas px-3.5 py-1.5 text-xs font-medium text-ink-strong hover:bg-hover"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Instructions card */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-muted">Instructions</span>
              {!editingPrompt && (
                <button
                  type="button"
                  onClick={() => {
                    setDPrompt(selected.prompt);
                    setEditingPrompt(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink-strong"
                >
                  <Pencil className="h-3 w-3" />
                  Edit
                </button>
              )}
            </div>
            {editingPrompt ? (
              <div className="space-y-2 rounded-xl border border-line bg-card/85 p-3">
                <textarea
                  rows={5}
                  value={dPrompt}
                  onChange={(e) => setDPrompt(e.target.value)}
                  className="w-full resize-y rounded-lg border border-line bg-canvas p-3 text-xs leading-relaxed text-ink-strong focus:border-accent focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingPrompt(false)}
                    className="rounded-lg border border-line bg-canvas px-3 py-1 text-xs text-ink-strong hover:bg-hover"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (dPrompt.trim()) onUpdate(selected.id, { prompt: dPrompt.trim() });
                      setEditingPrompt(false);
                    }}
                    className="rounded-lg bg-accent px-3 py-1 text-xs font-medium text-accent-fg hover:opacity-90"
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <div className="whitespace-pre-wrap rounded-xl border border-line bg-card/80 p-4 text-xs leading-relaxed text-ink">
                {selected.prompt}
              </div>
            )}
          </div>

          {/* Runs history */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-ink-muted">Runs</span>
              <span className="rounded-full bg-hover px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                {runs.length}
              </span>
            </div>
            {runs.length === 0 ? (
              <div className="rounded-xl border border-line bg-card/50 px-4 py-6 text-center text-xs text-ink-subtle">
                No runs yet. Click <strong>Run Now</strong> to test this automation right away.
              </div>
            ) : (
              <div className="divide-y divide-line/60 overflow-hidden rounded-xl border border-line bg-card/75">
                {runs.map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    disabled={!run.convId}
                    onClick={() => run.convId && onOpenConv?.(run.convId)}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-xs transition hover:bg-hover/60 disabled:cursor-default"
                  >
                    {run.status === "ok" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    ) : run.status === "error" ? (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-500" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 shrink-0 animate-pulse text-accent" />
                    )}
                    <span className="w-32 shrink-0 text-[11px] text-ink-muted">
                      {formatRunTime(run.at)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-ink-strong">
                      {run.summary || (run.status === "running" ? "Running…" : "Completed")}
                    </span>
                    {run.convId && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── LIST VIEW (Antigravity-style) ──
  const renderSection = (title: string, items: AutomationItem[]) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1.5">
        <div className="grid grid-cols-[1fr_110px_110px_52px] items-center gap-2 px-3 text-[11px] font-medium text-ink-subtle">
          <span>
            {title} <span className="ml-1 rounded-full bg-hover px-1.5 py-0.5 text-[10px]">{items.length}</span>
          </span>
          <span className="hidden sm:block">Next run</span>
          <span className="hidden sm:block">Last run</span>
          <span />
        </div>
        <div className="divide-y divide-line/60 overflow-hidden rounded-xl border border-line bg-card/70">
          {items.map((item) => (
            <div
              key={item.id}
              onClick={() => openDetail(item)}
              className="grid cursor-pointer grid-cols-[1fr_52px] items-center gap-2 px-3.5 py-3 transition hover:bg-hover/60 sm:grid-cols-[1fr_110px_110px_52px]"
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-ink-strong">{item.name}</div>
                <div className="truncate text-[11px] text-ink-muted">{item.schedule}</div>
              </div>
              <div className="hidden truncate text-[11px] text-ink-muted sm:block">
                {computeNextRunLabel(item)}
              </div>
              <div className="hidden truncate text-[11px] text-ink-muted sm:block">
                {item.lastRunAt ? formatRunTime(item.lastRunAt) : item.lastRun || "—"}
              </div>
              <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.enabled}
                  onClick={() => onToggle(item.id)}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    item.enabled ? "bg-accent" : "bg-line"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-card shadow transition-transform ${
                      item.enabled ? "translate-x-4" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-ink-strong">Automations</h1>
            <p className="mt-0.5 text-xs text-ink-muted">
              Runs automatically on schedule while the app is open — supporting multiple times per day.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onSetupInChat && (
              <button
                type="button"
                onClick={onSetupInChat}
                className="rounded-full border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink-strong hover:border-accent"
              >
                Set up in chat
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCModelId(activeModelId);
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg shadow-sm hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              New
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="flex items-center gap-2 rounded-xl border border-line bg-card/70 px-3 py-2">
          <Search className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search automations…"
            className="min-w-0 flex-1 bg-transparent text-xs text-ink-strong placeholder:text-ink-subtle focus:outline-none"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-line bg-card/50 px-4 py-10 text-center text-xs text-ink-subtle">
            No automations found. Click <strong>+ New</strong> to create one.
          </div>
        ) : (
          <div className="space-y-6">
            {renderSection("Scheduled", scheduledList)}
            {renderSection("Paused", pausedList)}
          </div>
        )}
      </div>

      {/* Create Automation Popup Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-5"
          onClick={() => setCreateOpen(false)}
        >
          <form
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <h3 className="text-sm font-semibold text-ink-strong">New Automation</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ink-muted">Name</span>
                <input
                  autoFocus
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="e.g. Daily Instagram Growth"
                  className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
                />
              </label>

              <div className="space-y-2.5">
                <span className="block text-[11px] font-medium text-ink-muted">Schedule</span>
                <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5 text-[11px]">
                  {(["daily", "weekly", "interval"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setCFreq(f)}
                      className={`rounded-md px-3 py-1 capitalize transition ${
                        cFreq === f
                          ? "bg-card font-medium text-ink-strong shadow-sm"
                          : "text-ink-muted hover:text-ink-strong"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>

                {cFreq === "daily" && renderDailyTimesEditor(cDailyTimes, setCDailyTimes)}

                {cFreq === "weekly" && (
                  <div className="space-y-2 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      {DAY_SHORT.map((lbl, idx) => {
                        const active = cWeeklyDays.includes(idx);
                        return (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() =>
                              setCWeeklyDays((prev) =>
                                prev.includes(idx)
                                  ? prev.length > 1
                                    ? prev.filter((d) => d !== idx)
                                    : prev
                                  : [...prev, idx].sort((a, b) => a - b)
                              )
                            }
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                              active
                                ? "border-accent bg-accent-soft text-accent"
                                : "border-line bg-canvas text-ink-muted hover:text-ink-strong"
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-ink-muted">At</span>
                      <input
                        type="time"
                        value={cWeeklyTime}
                        onChange={(e) => setCWeeklyTime(e.target.value)}
                        className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-strong"
                      />
                    </div>
                  </div>
                )}

                {cFreq === "interval" && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-ink-muted">Every</span>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={cIntervalMins}
                      onChange={(e) => setCIntervalMins(Math.max(1, Number(e.target.value) || 1))}
                      className="w-20 rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-strong"
                    />
                    <span className="text-ink-muted">minutes</span>
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-ink-muted">Model</span>
                  <select
                    value={cModelId}
                    onChange={(e) => setCModelId(e.target.value)}
                    className="w-full rounded-xl border border-line bg-canvas px-2.5 py-2 text-xs text-ink-strong"
                  >
                    {enabledModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-ink-muted">Runs in</span>
                  <select
                    value={cRunMode}
                    onChange={(e) => setCRunMode(e.target.value as "new_chat" | "same_chat")}
                    className="w-full rounded-xl border border-line bg-canvas px-2.5 py-2 text-xs text-ink-strong"
                  >
                    <option value="new_chat">New conversation each run</option>
                    <option value="same_chat">Continue same conversation</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ink-muted">Instructions</span>
                <textarea
                  required
                  rows={4}
                  value={cPrompt}
                  onChange={(e) => setCPrompt(e.target.value)}
                  placeholder="Describe exactly what the AI should do on each scheduled run…"
                  className="w-full resize-y rounded-xl border border-line bg-canvas p-3 text-xs leading-relaxed text-ink-strong focus:border-accent focus:outline-none"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-line bg-sidebar/40 px-5 py-3">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg border border-line bg-canvas px-3.5 py-1.5 text-xs font-medium text-ink-strong hover:bg-hover"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-accent-fg shadow-sm hover:opacity-90"
              >
                Create Automation
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
