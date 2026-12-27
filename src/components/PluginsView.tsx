import React, { useMemo, useState } from "react";
import { Check, ExternalLink, Loader2, Plug, Plus, Search, Trash2, X } from "lucide-react";
import { PLUGIN_CATALOG, type PluginEntry } from "../types";
import {
  connectMcpServer,
  loadMcpConfigs,
  removeMcpConfig,
  type McpServerConfig,
} from "../agent/mcp";
import { PluginLogo } from "./PluginLogo";

interface PluginsViewProps {
  installedIds: string[];
  onToggleInstall: (id: string) => void;
}

export const PluginsView: React.FC<PluginsViewProps> = ({ installedIds, onToggleInstall }) => {
  const [segment, setSegment] = useState<"marketplace" | "installed">("marketplace");
  const [query, setQuery] = useState("");
  const [configs, setConfigs] = useState<McpServerConfig[]>(() => loadMcpConfigs());

  const [modalTarget, setModalTarget] = useState<{
    id: string;
    name: string;
    vendor: string;
    auth: string;
    defaultUrl: string;
    docsUrl?: string;
    setupSteps?: string[];
    isCustom?: boolean;
  } | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftUrl, setDraftUrl] = useState("");
  const [draftToken, setDraftToken] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const configMap = useMemo(() => {
    const m = new Map<string, McpServerConfig>();
    for (const c of configs) m.set(c.id, c);
    return m;
  }, [configs]);

  const customConfigs = useMemo(
    () => configs.filter((c) => !PLUGIN_CATALOG.some((p) => p.id === c.id)),
    [configs]
  );

  const categories = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = PLUGIN_CATALOG.filter((p) => {
      const connected = configMap.has(p.id) || installedIds.includes(p.id);
      if (segment === "installed" && !connected) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.vendor.toLowerCase().includes(q)
      );
    });
    const map = new Map<string, PluginEntry[]>();
    for (const item of list) {
      map.set(item.category, [...(map.get(item.category) ?? []), item]);
    }
    return Array.from(map.entries());
  }, [segment, query, installedIds, configMap]);

  const totalConnected = configs.length;
  const featured = PLUGIN_CATALOG[0];
  const featuredConfig = configMap.get(featured.id);

  const openConnectModal = (entry: PluginEntry) => {
    const existing = configMap.get(entry.id);
    setModalTarget({
      id: entry.id,
      name: entry.name,
      vendor: entry.vendor,
      auth: entry.auth,
      defaultUrl: existing?.url ?? entry.mcpUrl ?? "",
      docsUrl: entry.docsUrl,
      setupSteps: entry.setupSteps,
    });
    setDraftName(entry.name);
    setDraftUrl(existing?.url ?? entry.mcpUrl ?? "");
    setDraftToken(existing?.token ?? "");
    setConnectError(null);
  };

  const openCustomModal = () => {
    const id = `custom-${Date.now()}`;
    setModalTarget({
      id,
      name: "Custom MCP Server",
      vendor: "Custom",
      auth: "Bearer / Public",
      defaultUrl: "",
      setupSteps: [
        "Paste any HTTP / Streamable HTTP MCP server endpoint URL below.",
        "If the server requires authentication, add its Bearer token or API key.",
        "Click Test & Connect to discover and enable its tools in chat.",
      ],
      isCustom: true,
    });
    setDraftName("");
    setDraftUrl("");
    setDraftToken("");
    setConnectError(null);
  };

  const openManageCustom = (cfg: McpServerConfig) => {
    setModalTarget({
      id: cfg.id,
      name: cfg.name,
      vendor: "Custom",
      auth: "Bearer / Public",
      defaultUrl: cfg.url,
      isCustom: true,
    });
    setDraftName(cfg.name);
    setDraftUrl(cfg.url);
    setDraftToken(cfg.token ?? "");
    setConnectError(null);
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTarget || connecting) return;
    setConnecting(true);
    setConnectError(null);
    const name = modalTarget.isCustom ? draftName.trim() || "Custom MCP" : modalTarget.name;
    const res = await connectMcpServer(modalTarget.id, name, draftUrl, draftToken);
    setConnecting(false);
    if (!res.ok) {
      setConnectError(res.error);
      return;
    }
    setConfigs(loadMcpConfigs());
    if (!installedIds.includes(modalTarget.id)) {
      onToggleInstall(modalTarget.id);
    }
    setModalTarget(null);
  };

  const handleDisconnect = (id: string) => {
    const next = removeMcpConfig(id);
    setConfigs(next);
    if (installedIds.includes(id)) {
      onToggleInstall(id);
    }
    setModalTarget(null);
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 py-8 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-ink-strong">Plugins</h1>
            <p className="mt-0.5 text-xs text-ink-muted">
              Connect real MCP servers with your API key or OAuth token. Discovered tools become live in chat automatically.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={openCustomModal}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-ink-strong transition hover:border-accent hover:text-accent"
            >
              <Plus className="h-3.5 w-3.5" />
              Custom MCP
            </button>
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
                Connected ({totalConnected})
              </button>
            </div>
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
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-line bg-card shadow-sm">
                <PluginLogo id={featured.id} className="h-9 w-9" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2 text-[11px] font-medium text-ink-muted">
                <span>Featured</span>
                <span>·</span>
                <span>{featured.auth}</span>
                {featuredConfig && (
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
                    {featuredConfig.tools.length} tools live
                  </span>
                )}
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
                  onClick={() => openConnectModal(featured)}
                  className={`mt-3.5 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    featuredConfig
                      ? "border border-line bg-canvas text-ink-strong hover:border-accent"
                      : "bg-accent text-accent-fg hover:opacity-90"
                  }`}
                >
                  {featuredConfig ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-accent" /> Manage
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" /> Connect
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {customConfigs.length > 0 && (
          <section>
            <h3 className="mb-3 text-sm font-semibold text-ink-strong">Custom MCP Servers</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {customConfigs.map((cfg) => (
                <div
                  key={cfg.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-accent/40 bg-card/70 p-3.5"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas text-accent">
                      <Plug className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-ink-strong">
                          {cfg.name}
                        </span>
                        <span className="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 text-[9px] font-semibold text-accent">
                          {cfg.tools.length} tools
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-ink-subtle">
                        {cfg.url}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openManageCustom(cfg)}
                    className="shrink-0 rounded-lg border border-line bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-strong hover:border-accent"
                  >
                    Manage
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {categories.length === 0 && customConfigs.length === 0 ? (
          <div className="rounded-xl border border-line bg-card/60 p-8 text-center text-sm text-ink-muted">
            {segment === "installed" && !query.trim()
              ? "No MCP plugins connected yet. Click Connect on any plugin or add a Custom MCP server URL."
              : "No plugins match your filter."}
          </div>
        ) : (
          categories.map(([category, items]) => (
            <section key={category}>
              <h3 className="mb-3 text-sm font-semibold text-ink-strong">{category}</h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {items.map((item) => {
                  const cfg = configMap.get(item.id);
                  return (
                    <div
                      key={item.id}
                      className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition hover:bg-card ${
                        cfg ? "border-accent/45 bg-card/80" : "border-line/80 bg-card/50"
                      }`}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas text-ink-strong">
                          <PluginLogo id={item.id} className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-medium text-ink-strong">
                              {item.name}
                            </span>
                            {cfg ? (
                              <span className="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 text-[9px] font-semibold text-accent">
                                Connected · {cfg.tools.length} tools
                              </span>
                            ) : (
                              <span className="shrink-0 rounded border border-line bg-canvas px-1.5 py-0.5 text-[9px] font-medium text-ink-subtle">
                                {item.auth}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-xs text-ink-muted">
                            {item.description}
                          </div>
                          {(cfg?.url || item.mcpUrl) && (
                            <div
                              className="mt-1 truncate font-mono text-[10px] text-ink-subtle"
                              title={cfg?.url || item.mcpUrl}
                            >
                              {cfg?.url || item.mcpUrl}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openConnectModal(item)}
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${
                          cfg
                            ? "bg-accent-soft text-accent"
                            : "text-ink-muted hover:bg-hover hover:text-ink-strong"
                        }`}
                        title={cfg ? "Manage connection" : `Connect ${item.name}`}
                        aria-label={cfg ? `Manage ${item.name}` : `Connect ${item.name}`}
                      >
                        {cfg ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-4 w-4" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      {/* Connect / Manage MCP Modal */}
      {modalTarget && (() => {
        const existing = configMap.get(modalTarget.id);
        return (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
            onClick={() => setModalTarget(null)}
          >
            <form
              onSubmit={(e) => void handleConnect(e)}
              className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-card p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas">
                    {modalTarget.isCustom ? (
                      <Plug className="h-4 w-4 text-accent" />
                    ) : (
                      <PluginLogo id={modalTarget.id} className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-base font-semibold text-ink-strong">
                      {existing ? "Manage " : "Connect "}
                      {modalTarget.name}
                    </h4>
                    <p className="text-[11px] text-ink-muted">
                      {modalTarget.vendor} · {modalTarget.auth}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalTarget(null)}
                  className="rounded-lg p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3">
                {modalTarget.setupSteps && modalTarget.setupSteps.length > 0 && (
                  <div className="rounded-xl border border-line bg-sidebar/60 p-3">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-ink-strong">
                        How to get credentials
                      </span>
                      {modalTarget.docsUrl && (
                        <a
                          href={modalTarget.docsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                        >
                          <span>Open {modalTarget.vendor}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    <ol className="space-y-1 text-[11px] leading-relaxed text-ink-muted">
                      {modalTarget.setupSteps.map((step, i) => (
                        <li key={step} className="flex items-start gap-1.5">
                          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-card text-[9px] font-semibold text-ink-strong border border-line">
                            {i + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {modalTarget.isCustom && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-strong">
                      Server Name
                    </label>
                    <input
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="e.g. My Company MCP"
                      className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-strong">
                    MCP Server URL
                  </label>
                  <input
                    required
                    value={draftUrl}
                    onChange={(e) => setDraftUrl(e.target.value)}
                    placeholder="https://mcp.example.com/mcp"
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink-strong focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-strong">
                    Bearer Token / API Key
                  </label>
                  <input
                    type="password"
                    value={draftToken}
                    onChange={(e) => setDraftToken(e.target.value)}
                    placeholder="Optional for public servers — paste OAuth/API token"
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink-strong focus:border-accent focus:outline-none"
                  />
                  <p className="mt-1 text-[10px] text-ink-subtle">
                    Tested live via MCP <code className="font-mono">initialize</code> +{" "}
                    <code className="font-mono">tools/list</code> through your local harness proxy.
                  </p>
                </div>

                {connectError && (
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-500">
                    {connectError}
                  </div>
                )}

                {existing && existing.tools.length > 0 && (
                  <div className="rounded-xl border border-line bg-canvas p-3">
                    <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                      Live Tools Discovered ({existing.tools.length})
                    </div>
                    <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                      {existing.tools.map((t) => (
                        <span
                          key={t.name}
                          className="rounded border border-line bg-card px-1.5 py-0.5 font-mono text-[10px] text-ink-strong"
                          title={t.description}
                        >
                          {t.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {existing ? (
                  <button
                    type="button"
                    onClick={() => handleDisconnect(modalTarget.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-red-500 hover:border-red-500/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Disconnect
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalTarget(null)}
                    className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong hover:bg-hover"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={connecting || !draftUrl.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg shadow-sm transition hover:opacity-90 disabled:opacity-45"
                  >
                    {connecting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {connecting ? "Connecting…" : existing ? "Reconnect & Test" : "Test & Connect"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        );
      })()}
    </div>
  );
};
