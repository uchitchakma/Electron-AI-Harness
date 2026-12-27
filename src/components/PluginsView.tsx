import React, { useMemo, useState } from "react";
import {
  BookOpen,
  Bug,
  Calendar,
  Check,
  Cloud,
  CreditCard,
  Database,
  FileText,
  Film,
  GitBranch,
  HardDrive,
  ListChecks,
  Mail,
  MessageSquare,
  Palette,
  Plus,
  Search,
  Sheet,
  Wrench,
} from "lucide-react";
import { PLUGIN_CATALOG } from "../types";

interface PluginsViewProps {
  installedIds: string[];
  onToggleInstall: (id: string) => void;
}

function pluginIcon(id: string) {
  switch (id) {
    case "higgsfield":
      return Film;
    case "figma":
      return Palette;
    case "google-sheets":
      return Sheet;
    case "google-drive":
      return HardDrive;
    case "gmail":
      return Mail;
    case "google-docs":
      return FileText;
    case "google-calendar":
      return Calendar;
    case "github":
      return GitBranch;
    case "supabase":
      return Database;
    case "cloudflare":
      return Cloud;
    case "sentry":
      return Bug;
    case "notion":
      return BookOpen;
    case "linear":
      return ListChecks;
    case "slack":
      return MessageSquare;
    case "stripe":
      return CreditCard;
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
        p.category.toLowerCase().includes(q) ||
        p.vendor.toLowerCase().includes(q)
      );
    });
    const map = new Map<string, typeof PLUGIN_CATALOG>();
    for (const item of list) {
      map.set(item.category, [...(map.get(item.category) ?? []), item]);
    }
    return Array.from(map.entries());
  }, [segment, query, installedIds]);

  const featured = PLUGIN_CATALOG[0];
  const FeaturedIcon = pluginIcon(featured.id);
  const featuredInstalled = installedIds.includes(featured.id);

  return (
    <div className="flex-1 overflow-y-auto px-6 py-8 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-ink-strong">Plugins</h1>
            <p className="mt-0.5 text-xs text-ink-muted">
              Core tools (Files, Shell, Browser, Web Search, MCP Client) are built in. Install optional third-party MCP integrations below.
            </p>
          </div>
          <div className="inline-flex shrink-0 rounded-full border border-line bg-sidebar p-0.5">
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
            placeholder="Search third-party MCP plugins (e.g. Figma, Google Sheets, Higgsfield)..."
            className="w-full rounded-full border border-line bg-card/80 py-2 pl-10 pr-4 text-sm text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
          />
        </div>

        {segment === "marketplace" && !query.trim() && (
          <div className="grid grid-cols-1 items-center gap-6 rounded-2xl border border-line bg-card p-6 sm:grid-cols-2">
            <div className="flex h-36 items-center justify-center rounded-xl bg-accent-soft">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-accent/30 bg-card text-accent shadow-sm">
                <FeaturedIcon className="h-8 w-8" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2 text-[11px] font-medium text-ink-muted">
                <span>Featured</span>
                <span>·</span>
                <span>{featured.auth}</span>
              </div>
              <h2 className="mt-1 text-lg font-semibold text-ink-strong">{featured.name}</h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">{featured.description}</p>
              {featured.mcpUrl && (
                <code className="mt-2 inline-block rounded border border-line bg-canvas px-2 py-0.5 font-mono text-[10px] text-ink-subtle">
                  {featured.mcpUrl}
                </code>
              )}
              <div>
                <button
                  type="button"
                  onClick={() => onToggleInstall(featured.id)}
                  className={`mt-3.5 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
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
          </div>
        )}

        {categories.length === 0 ? (
          <div className="rounded-xl border border-line bg-card/60 p-8 text-center text-sm text-ink-muted">
            {segment === "installed" && !query.trim()
              ? "No third-party plugins installed yet. Browse Marketplace to add MCP integrations."
              : "No plugins match your filter."}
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
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-medium text-ink-strong">
                              {item.name}
                            </span>
                            <span className="shrink-0 rounded border border-line bg-canvas px-1.5 py-0.5 text-[9px] font-medium text-ink-subtle">
                              {item.auth}
                            </span>
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-xs text-ink-muted">
                            {item.description}
                          </div>
                          {item.mcpUrl && (
                            <div className="mt-1 truncate font-mono text-[10px] text-ink-subtle" title={item.mcpUrl}>
                              {item.mcpUrl}
                            </div>
                          )}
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
