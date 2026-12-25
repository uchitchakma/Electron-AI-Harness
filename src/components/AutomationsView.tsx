import React from "react";
import { Clock, Plus } from "lucide-react";
import type { AutomationItem } from "../types";

interface AutomationsViewProps {
  automations: AutomationItem[];
  onToggle: (id: string) => void;
  onAdd: () => void;
}

export const AutomationsView: React.FC<AutomationsViewProps> = ({
  automations,
  onToggle,
  onAdd,
}) => {
  return (
    <div className="flex-1 overflow-y-auto px-8 py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-ink-strong">Automations</h1>
            <p className="mt-1 text-xs text-ink-muted">
              Schedule recurring tasks for Electron AI Harness to run on your local workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg transition hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            New automation
          </button>
        </div>

        <div className="space-y-2.5">
          {automations.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-4 rounded-xl border border-line bg-card/70 px-4 py-3.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-ink-strong">{item.name}</span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-line bg-canvas px-2 py-0.5 text-[10px] text-ink-muted">
                    <Clock className="h-2.5 w-2.5" />
                    {item.schedule}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs text-ink-muted">{item.prompt}</p>
              </div>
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
          ))}
        </div>
      </div>
    </div>
  );
};
