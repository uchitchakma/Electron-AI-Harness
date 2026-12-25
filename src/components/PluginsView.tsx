import React, { useMemo, useState } from "react";
import { Check, Cpu, FolderCode, Globe, Plug, Plus, Search, Terminal, Wrench } from "lucide-react";
import { PLUGIN_CATALOG } from "../types";

interface PluginsViewProps {
  installedIds: string[];
  onToggleInstall: (id: string) => void;
}

function pluginIcon(id: string) {
  switch (id) {
    case "llama-cpp-runtime":
      return Cpu;
    case "workspace-fs":
      return FolderCode;
    case "shell-runner":
      return Terminal;
    case "web-search":
    case "browser-preview":
      return Globe;
    case "mcp-bridge":
      return Plug;
    default:
      return Wrench;
  }
}

export const PluginsView: React.FC<PluginsViewProps> = ({ installedIds, onToggleInstall }) => {
  const [segment, setSegment] = useState<"marketplace" | "installed">("marketplace");
  const [query, setQuery] = useState("");

  const categories = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = PLUGIN_CATALOG.filter((p) => {
      if (segment === "installed" && !installedIds.includes(p.id)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
    const map = new Map<string, typeof PLUGIN_CATALOG>();
    for (const item of list) {
      map.set(item.category, [...(map.get(item.category) ?? []), item]);
    }
    return Array.from(map.entries());
  }, [segment, query, installedIds]);

  const featured = PLUGIN_CATALOG[0];
  const featuredInstalled = installedIds.includes(featured.id);

  return (
    <div className="flex-1 overflow-y-auto px-8 py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold text-ink-strong">Plugins</h1>
          <div className="inline-flex rounded-full border border-line bg-sidebar p-0.5">
            <button
              type="button"
              onClick={() => setSegment("marketplace")}
              className={`rounded-full px-3 py-1 text-xs transition ${
                segment === "marketplace"
                  ? "bg-card font-medium text-ink-strong shadow-sm"
                  : "text-ink-muted hover:text-ink-strong"
              }`}
            >
              Marketplace
            </button>
            <button
              type="button"
              onClick={() => setSegment("installed")}
              className={`rounded-full px-3 py-1 text-xs transition ${
                segment === "installed"
                  ? "bg-card font-medium text-ink-strong shadow-sm"
                  : "text-ink-muted hover:text-ink-strong"
              }`}
            >
              Installed ({installedIds.length})
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-ink-subtle" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search plugins..."
            className="w-full rounded-full border border-line bg-card/80 py-2 pl-10 pr-4 text-sm text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
          />
        </div>

        {segment === "marketplace" && !query.trim() && (
          <div className="grid grid-cols-1 items-center gap-6 rounded-2xl border border-line bg-card p-6 sm:grid-cols-2">
            <div className="flex h-36 items-center justify-center rounded-xl bg-accent-soft">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-accent/30 bg-card text-accent shadow-sm">
                <Cpu className="h-8 w-8" />
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-ink-muted">Featured</div>
              <h2 className="mt-1 text-lg font-semibold text-ink-strong">{featured.name}</h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">{featured.description}</p>
              <button
                type="button"
                onClick={() => onToggleInstall(featured.id)}
                className={`mt-4 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  featuredInstalled
                    ? "border border-line bg-canvas text-ink-strong"
                    : "bg-accent text-accent-fg hover:opacity-90"
                }`}
              >
                {featuredInstalled ? (
                  <>
                    <Check className="h-3.5 w-3.5" /> Installed
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" /> Add
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {categories.length === 0 ? (
          <div className="rounded-xl border border-line bg-card/60 p-8 text-center text-sm text-ink-muted">
            No plugins match your filter.
          </div>
        ) : (
          categories.map(([category, items]) => (
            <section key={category}>
              <h3 className="mb-3 text-sm font-semibold text-ink-strong">{category}</h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {items.map((item) => {
                  const Icon = pluginIcon(item.id);
                  const installed = installedIds.includes(item.id);
                  return (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-line/80 bg-card/50 p-3.5 transition hover:bg-card"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas text-ink-strong">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-ink-strong">
                            {item.name}
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-xs text-ink-muted">
                            {item.description}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleInstall(item.id)}
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${
                          installed
                            ? "bg-accent-soft text-accent"
                            : "text-ink-muted hover:bg-hover hover:text-ink-strong"
                        }`}
                        title={installed ? "Installed (click to remove)" : "Install plugin"}
                        aria-label={installed ? `Remove ${item.name}` : `Install ${item.name}`}
                      >
                        {installed ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-4 w-4" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
};
