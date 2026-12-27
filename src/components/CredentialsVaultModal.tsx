import React, { useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, Plus, Trash2, X } from "lucide-react";

export type CredentialKind = "ssh" | "ftp" | "wordpress" | "api_key" | "password" | "custom";

export interface VaultCredential {
  id: string;
  label: string;
  kind: CredentialKind;
  host?: string;
  username?: string;
  secret: string;
  notes?: string;
  /** Which project owns this credential; undefined or "global" means shared across all projects. */
  projectPath?: string;
  updatedAt: string;
}

const STORAGE_VAULT = "eai_harness_vault_v1";

export function loadVaultCredentials(): VaultCredential[] {
  try {
    const raw = localStorage.getItem(STORAGE_VAULT);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VaultCredential[]) : [];
  } catch {
    return [];
  }
}

export function saveVaultCredentials(items: VaultCredential[]): void {
  try {
    localStorage.setItem(STORAGE_VAULT, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export function getVaultForProject(projectPath?: string): VaultCredential[] {
  const all = loadVaultCredentials();
  if (!projectPath) return all;
  return all.filter(
    (c) => !c.projectPath || c.projectPath === "global" || c.projectPath === projectPath
  );
}

export function buildVaultSummaryForPrompt(projectPath?: string): string {
  const items = getVaultForProject(projectPath);
  const scopeLabel =
    !projectPath || projectPath === "public" || projectPath === "."
      ? "this project"
      : `project "${projectPath}"`;
  if (items.length === 0) {
    return `\n\nCredentials Vault: Electron AI Harness includes a built-in project-scoped Credentials Vault (top-bar Key icon or + Add Context → Credentials Vault) where the user can safely store SSH hosts/key paths, FTP logins, WordPress App Passwords, API keys, and passwords. No credentials are saved yet for ${scopeLabel} — when you need one, tell the user to add it in the Credentials Vault (never ask them to paste raw secrets into chat).`;
  }
  const lines = items.map(
    (c) =>
      `- ${c.label} (type: ${c.kind}, scope: ${
        !c.projectPath || c.projectPath === "global" ? "all projects" : c.projectPath
      }${c.host ? `, host: ${c.host}` : ""}${
        c.username ? `, user: ${c.username}` : ""
      })`
  );
  return `\n\nCredentials Vault for ${scopeLabel} (built into Electron AI Harness — top-bar Key icon or + Add Context → Credentials Vault). Saved entries (never echo raw secrets back to the user):\n${lines.join("\n")}`;
}

export const CredentialsVaultModal: React.FC<{
  open: boolean;
  projectPath?: string;
  projectLabel?: string;
  initialLabel?: string;
  initialKind?: CredentialKind;
  onClose: () => void;
  onInsertReference?: (cred: VaultCredential) => void;
}> = ({
  open,
  projectPath = "public",
  projectLabel = "Public",
  initialLabel = "",
  initialKind = "ssh",
  onClose,
  onInsertReference,
}) => {
  const [items, setItems] = useState<VaultCredential[]>(() => loadVaultCredentials());
  const [scopeFilter, setScopeFilter] = useState<"project" | "all">("project");
  const [adding, setAdding] = useState<boolean>(Boolean(initialLabel));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState(initialLabel);
  const [kind, setKind] = useState<CredentialKind>(initialKind);
  const [host, setHost] = useState("");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [notes, setNotes] = useState("");
  const [credScope, setCredScope] = useState<"project" | "global">("project");
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const persist = (next: VaultCredential[]) => {
    setItems(next);
    saveVaultCredentials(next);
  };

  const resetForm = () => {
    setAdding(false);
    setEditingId(null);
    setLabel("");
    setKind("ssh");
    setHost("");
    setUsername("");
    setSecret("");
    setNotes("");
    setCredScope("project");
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !secret.trim()) return;
    const entry: VaultCredential = {
      id: editingId ?? `cred-${Date.now()}`,
      label: label.trim(),
      kind,
      host: host.trim() || undefined,
      username: username.trim() || undefined,
      secret: secret.trim(),
      notes: notes.trim() || undefined,
      projectPath: credScope === "global" ? "global" : projectPath,
      updatedAt: new Date().toISOString(),
    };
    const next = editingId
      ? items.map((x) => (x.id === editingId ? entry : x))
      : [entry, ...items];
    persist(next);
    resetForm();
  };

  const handleEdit = (c: VaultCredential) => {
    setEditingId(c.id);
    setLabel(c.label);
    setKind(c.kind);
    setHost(c.host ?? "");
    setUsername(c.username ?? "");
    setSecret(c.secret);
    setNotes(c.notes ?? "");
    setCredScope(!c.projectPath || c.projectPath === "global" ? "global" : "project");
    setAdding(true);
  };

  const visibleItems =
    scopeFilter === "all"
      ? items
      : items.filter(
          (c) => !c.projectPath || c.projectPath === "global" || c.projectPath === projectPath
        );

  const handleDelete = (id: string) => {
    persist(items.filter((x) => x.id !== id));
  };

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1200);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-ink-strong">Credentials Vault</h3>
              <p className="text-[11px] text-ink-muted">
                Connected to <strong className="text-ink-strong">{projectLabel}</strong> · masked by default, stored locally.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {!adding && (
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setAdding(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-medium text-accent-fg shadow-sm hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Credential
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
              aria-label="Close vault"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {adding ? (
            <form onSubmit={handleSave} className="space-y-3 rounded-xl border border-line bg-canvas p-4">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-strong">Label</label>
                  <input
                    autoFocus
                    required
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="e.g. Hostinger SSH"
                    className="w-full rounded-lg border border-line bg-card px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-strong">Type</label>
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as CredentialKind)}
                    className="w-full rounded-lg border border-line bg-card px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
                  >
                    <option value="ssh">SSH Server</option>
                    <option value="ftp">FTP / SFTP</option>
                    <option value="wordpress">WordPress App Password</option>
                    <option value="api_key">API Key / Token</option>
                    <option value="password">Password</option>
                    <option value="custom">Custom / Env</option>
                  </select>
                </div>
              </div>

              {(kind === "ssh" || kind === "ftp" || kind === "wordpress") && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-strong">
                      Host / URL / Port
                    </label>
                    <input
                      value={host}
                      onChange={(e) => setHost(e.target.value)}
                      placeholder={
                        kind === "wordpress"
                          ? "https://example.com"
                          : "89.117.27.29:65002"
                      }
                      className="w-full rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink-strong focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-strong">
                      Username
                    </label>
                    <input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="e.g. u898495121"
                      className="w-full rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink-strong focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-ink-strong">
                  {kind === "ssh" ? "SSH Key Path or Secret" : "API Key / Password / App Password"}
                </label>
                <input
                  required
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder={kind === "ssh" ? "~/.ssh/id_ed25519" : "Paste secret value…"}
                  className="w-full rounded-lg border border-line bg-card px-3 py-2 font-mono text-xs text-ink-strong focus:border-accent focus:outline-none"
                />
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-strong">
                    Scope
                  </label>
                  <select
                    value={credScope}
                    onChange={(e) => setCredScope(e.target.value as "project" | "global")}
                    className="w-full rounded-lg border border-line bg-card px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
                  >
                    <option value="project">This Project ({projectLabel})</option>
                    <option value="global">All Projects (Shared)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-strong">
                    Notes (optional)
                  </label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Web root /home/user/public_html"
                    className="w-full rounded-lg border border-line bg-card px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink-strong hover:bg-hover"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg shadow-sm hover:opacity-90"
                >
                  {editingId ? "Update Credential" : "Save to Vault"}
                </button>
              </div>
            </form>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-canvas/50 px-6 py-10 text-center">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-card text-accent">
                <KeyRound className="h-4 w-4" />
              </div>
              <div className="text-sm font-medium text-ink-strong">No credentials saved yet</div>
              <p className="mt-1 max-w-xs text-xs text-ink-muted">
                Store SSH hosts, FTP logins, WordPress App Passwords, or API keys safely in one place and reuse them across chats.
              </p>
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="mt-4 inline-flex items-center gap-1 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg"
              >
                <Plus className="h-3.5 w-3.5" />
                Add First Credential
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-1">
                <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setScopeFilter("project")}
                    className={`rounded-md px-2.5 py-1 transition ${
                      scopeFilter === "project"
                        ? "bg-card font-medium text-ink-strong shadow-sm"
                        : "text-ink-muted hover:text-ink-strong"
                    }`}
                  >
                    {projectLabel} + Shared
                  </button>
                  <button
                    type="button"
                    onClick={() => setScopeFilter("all")}
                    className={`rounded-md px-2.5 py-1 transition ${
                      scopeFilter === "all"
                        ? "bg-card font-medium text-ink-strong shadow-sm"
                        : "text-ink-muted hover:text-ink-strong"
                    }`}
                  >
                    All ({items.length})
                  </button>
                </div>
              </div>
              {visibleItems.map((c) => {
                const isShown = Boolean(revealed[c.id]);
                return (
                  <div
                    key={c.id}
                    className="rounded-xl border border-line bg-canvas/70 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-ink-strong">
                            {c.label}
                          </span>
                          <span className="shrink-0 rounded border border-line bg-card px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-ink-subtle">
                            {c.kind}
                          </span>
                        </div>
                        {(c.host || c.username) && (
                          <div className="mt-0.5 truncate font-mono text-[10.5px] text-ink-muted">
                            {c.username ? `${c.username}@` : ""}
                            {c.host || ""}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {onInsertReference && (
                          <button
                            type="button"
                            onClick={() => {
                              onInsertReference(c);
                              onClose();
                            }}
                            className="rounded-lg border border-line bg-card px-2 py-1 text-[10.5px] font-medium text-accent hover:border-accent"
                          >
                            Use in Chat
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleEdit(c)}
                          className="rounded-lg border border-line bg-card px-2 py-1 text-[10.5px] font-medium text-ink-muted hover:text-ink-strong"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(c.id)}
                          className="rounded p-1 text-ink-subtle hover:bg-hover hover:text-red-500"
                          aria-label={`Delete ${c.label}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-card px-2.5 py-1.5">
                      <code className="min-w-0 truncate font-mono text-[11px] text-ink-strong">
                        {isShown ? c.secret : "•".repeat(Math.min(20, Math.max(8, c.secret.length)))}
                      </code>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setRevealed((prev) => ({ ...prev, [c.id]: !isShown }))
                          }
                          className="rounded p-1 text-ink-subtle hover:bg-hover hover:text-ink-strong"
                          aria-label={isShown ? "Hide secret" : "Show secret"}
                        >
                          {isShown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(c.id, c.secret)}
                          className="rounded p-1 text-ink-subtle hover:bg-hover hover:text-ink-strong"
                          aria-label="Copy secret"
                        >
                          {copiedId === c.id ? (
                            <Check className="h-3.5 w-3.5 text-accent" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    {c.notes && <p className="text-[11px] text-ink-muted">{c.notes}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
