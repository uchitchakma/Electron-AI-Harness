import React, { useState } from "react";
import { Clock, Play, Plus, Trash2, X } from "lucide-react";
import type { AutomationItem } from "../types";

interface AutomationsViewProps {
  automations: AutomationItem[];
  onToggle: (id: string) => void;
  onCreate: (item: { name: string; schedule: string; prompt: string }) => void;
  onRunNow: (item: AutomationItem) => void;
  onDelete: (id: string) => void;
}

export const AutomationsView: React.FC<AutomationsViewProps> = ({
  automations,
  onToggle,
  onCreate,
  onRunNow,
  onDelete,
}) => {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [schedule, setSchedule] = useState("Daily at 10:00 AM");
  const [prompt, setPrompt] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !prompt.trim()) return;
    onCreate({
      name: name.trim(),
      schedule: schedule.trim() || "Manual",
      prompt: prompt.trim(),
    });
    setName("");
    setSchedule("Daily at 10:00 AM");
    setPrompt("");
    setCreating(false);
  };

  return (
    <div className="flex-1 overflow-y-auto px-8 py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-ink-strong">Automations</h1>
            <p className="mt-1 text-xs text-ink-muted">
              Create recurring prompts and test them right away with <strong>Run now</strong>.
              Background cron execution runs in the Tauri desktop scheduler.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg transition hover:opacity-90"
          >
            {creating ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {creating ? "Cancel" : "New automation"}
          </button>
        </div>

        {creating && (
          <form
            onSubmit={handleSubmit}
            className="space-y-3 rounded-xl border border-line bg-card/85 p-4 shadow-sm"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ink-muted">Name</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Daily code review"
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  required
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ink-muted">Schedule</span>
                <input
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value)}
                  placeholder="Daily at 9:00 AM"
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-ink-muted">Prompt</span>
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Inspect recent changes and summarize any issues or TODOs."
                className="w-full resize-none rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                required
              />
            </label>
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg transition hover:opacity-90"
              >
                Save automation
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2.5">
          {automations.length === 0 && (
            <div className="rounded-xl border border-line bg-card/50 px-4 py-8 text-center text-xs text-ink-subtle">
              No automations yet. Click <strong>New automation</strong> to add one.
            </div>
          )}
          {automations.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-4 rounded-xl border border-line bg-card/70 px-4 py-3.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-ink-strong">{item.name}</span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-line bg-canvas px-2 py-0.5 text-[10px] text-ink-muted">
                    <Clock className="h-2.5 w-2.5" />
                    {item.schedule}
                  </span>
                  {item.lastRun && item.lastRun !== "Never" && (
                    <span className="text-[10px] text-ink-subtle">Last run: {item.lastRun}</span>
                  )}
                </div>
                <p className="mt-1 truncate text-xs text-ink-muted">{item.prompt}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRunNow(item)}
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-strong transition hover:border-accent hover:text-accent"
                  title="Run this prompt now"
                >
                  <Play className="h-3 w-3" />
                  Run now
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  className="rounded-lg p-1.5 text-ink-subtle transition hover:bg-hover hover:text-red-600"
                  title="Delete automation"
                  aria-label="Delete automation"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.enabled}
                  onClick={() => onToggle(item.id)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    item.enabled ? "bg-accent" : "bg-line"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-card shadow transition-transform ${
                      item.enabled ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
