import React, { useState } from "react";
import { Folder, Pencil, Plus, Trash2, X } from "lucide-react";

export interface ProjectPermissionSettings {
  preset: "inherit" | "ask" | "balanced" | "turbo";
  fileRules: string[];
  networkRules: string[];
  terminalRules: string[];
  mcpEnabled: boolean;
  pluginAutoApprove: boolean;
  pluginScope: "all" | "project";
}

export const DEFAULT_PROJECT_PERMISSIONS: ProjectPermissionSettings = {
  preset: "inherit",
  fileRules: [],
  networkRules: [],
  terminalRules: [],
  mcpEnabled: true,
  pluginAutoApprove: false,
  pluginScope: "all",
};

export interface EditableProject {
  id: string;
  name: string;
  path: string;
  description?: string;
  folders?: string[];
  permissions?: ProjectPermissionSettings;
}

type RuleSection = "file" | "network" | "terminal" | "mcp" | "plugins" | null;

export const ProjectSettingsModal: React.FC<{
  project: EditableProject;
  installedPluginsCount: number;
  onClose: () => void;
  onSave: (patch: {
    name: string;
    path: string;
    description: string;
    folders: string[];
    permissions: ProjectPermissionSettings;
  }) => void;
}> = ({ project, installedPluginsCount, onClose, onSave }) => {
  const isPublic = project.id === "public";
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? "");
  const [editingName, setEditingName] = useState(false);
  const [folders, setFolders] = useState<string[]>(() =>
    project.folders && project.folders.length > 0 ? project.folders : [project.path]
  );
  const [perms, setPerms] = useState<ProjectPermissionSettings>(() => ({
    ...DEFAULT_PROJECT_PERMISSIONS,
    ...(project.permissions ?? {}),
  }));
  const [openSection, setOpenSection] = useState<RuleSection>(null);
  const [newRule, setNewRule] = useState("");

  const pickFolder = async () => {
    const w = window as unknown as {
      showDirectoryPicker?: () => Promise<{ name: string }>;
    };
    if (typeof w.showDirectoryPicker === "function") {
      try {
        const dir = await w.showDirectoryPicker();
        if (dir?.name && !folders.includes(dir.name)) {
          setFolders((prev) => [...prev, dir.name]);
        }
      } catch {
        // user cancelled
      }
      return;
    }
    const inp = document.createElement("input");
    inp.type = "file";
    (inp as unknown as { webkitdirectory: boolean }).webkitdirectory = true;
    inp.onchange = () => {
      const f = inp.files?.[0];
      const rel = (f as unknown as { webkitRelativePath?: string })?.webkitRelativePath ?? "";
      const folder = rel.split("/")[0] || f?.name || "";
      if (folder && !folders.includes(folder)) {
        setFolders((prev) => [...prev, folder]);
      }
    };
    inp.click();
  };

  const addRule = (kind: "fileRules" | "networkRules" | "terminalRules") => {
    const val = newRule.trim();
    if (!val) return;
    setPerms((prev) => ({
      ...prev,
      [kind]: prev[kind].includes(val) ? prev[kind] : [...prev[kind], val],
    }));
    setNewRule("");
  };

  const removeRule = (kind: "fileRules" | "networkRules" | "terminalRules", val: string) => {
    setPerms((prev) => ({
      ...prev,
      [kind]: prev[kind].filter((x) => x !== val),
    }));
  };

  const handleSave = () => {
    const cleanFolders = folders.length > 0 ? folders : [project.path];
    onSave({
      name: isPublic ? project.name : name.trim() || project.name,
      path: cleanFolders[0],
      description: description.trim(),
      folders: cleanFolders,
      permissions: perms,
    });
    onClose();
  };

  const toggleSection = (s: RuleSection) => {
    setNewRule("");
    setOpenSection((prev) => (prev === s ? null : s));
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-canvas shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              {editingName && !isPublic ? (
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => setEditingName(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setEditingName(false);
                  }}
                  className="rounded-md border border-accent bg-card px-2 py-0.5 text-lg font-semibold text-ink-strong focus:outline-none"
                />
              ) : (
                <>
                  <h3 className="truncate text-lg font-semibold text-ink-strong">
                    {name || project.name}
                  </h3>
                  {!isPublic && (
                    <button
                      type="button"
                      onClick={() => setEditingName(true)}
                      className="rounded p-1 text-ink-subtle hover:bg-hover hover:text-ink-strong"
                      title="Rename project"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </>
              )}
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Manage project folders, agent settings, and permissions.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-line bg-card p-1.5 text-ink-muted transition hover:text-ink-strong"
            aria-label="Close project settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Project Context */}
          <section className="space-y-2">
            <h4 className="text-xs font-semibold text-ink-strong">Project Context (About this project)</h4>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what this project is about, tech stack, servers, conventions, or goals. Every chat inside this project receives this context automatically."
              className="w-full resize-none rounded-xl border border-line bg-card/70 px-3.5 py-2.5 text-xs leading-relaxed text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
            />
          </section>

          {/* Folders */}
          <section className="space-y-2">
            <h4 className="text-xs font-semibold text-ink-strong">Folders</h4>
            <div className="overflow-hidden rounded-xl border border-line bg-card/60">
              {folders.map((folder) => (
                <div
                  key={folder}
                  className="flex items-center justify-between gap-2 border-b border-line/70 px-3.5 py-2.5 last:border-b-0"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Folder className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                    <span className="truncate font-mono text-xs text-ink-strong">{folder}</span>
                  </div>
                  {folders.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setFolders((prev) => prev.filter((f) => f !== folder))}
                      className="shrink-0 rounded p-0.5 text-ink-subtle hover:bg-hover hover:text-red-500"
                      title="Remove folder"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() => void pickFolder()}
                className="flex w-full items-center justify-center gap-1.5 bg-sidebar/50 px-3 py-2 text-xs font-medium text-ink-strong transition hover:bg-hover"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Folder
              </button>
            </div>
          </section>

          {/* Permission Settings */}
          <section className="space-y-2.5">
            <div>
              <h4 className="text-xs font-semibold text-ink-strong">Permission Settings</h4>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Rules applied when agents work inside <strong className="text-ink-strong">{name || project.name}</strong>. Inherits global permissions unless overridden.
              </p>
            </div>

            <div className="divide-y divide-line rounded-xl border border-line bg-card/60">
              {/* Preset */}
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="text-xs font-semibold text-ink-strong">Permission preset</div>
                  <div className="text-[11px] text-ink-muted">
                    Controls the actions the agent can take.
                  </div>
                </div>
                <select
                  value={perms.preset}
                  onChange={(e) =>
                    setPerms((prev) => ({
                      ...prev,
                      preset: e.target.value as ProjectPermissionSettings["preset"],
                    }))
                  }
                  className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
                >
                  <option value="inherit">Inherit Global</option>
                  <option value="ask">Ask</option>
                  <option value="balanced">Balanced</option>
                  <option value="turbo">Turbo</option>
                </select>
              </div>

              {/* File access rules */}
              <div className="px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-strong">
                      <span>File access rules</span>
                      <span className="rounded bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-ink-subtle border border-line">
                        {perms.fileRules.length}
                      </span>
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      Configure allowed and denied paths for file reads and writes.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleSection("file")}
                    className="rounded-lg border border-line bg-canvas px-3 py-1 text-xs font-medium text-ink-strong hover:border-accent"
                  >
                    {openSection === "file" ? "Close" : "Open"}
                  </button>
                </div>
                {openSection === "file" && (
                  <div className="mt-2.5 space-y-2">
                    <div className="flex gap-1.5">
                      <input
                        value={newRule}
                        onChange={(e) => setNewRule(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") addRule("fileRules");
                        }}
                        placeholder="e.g. allow:src/** or deny:.env"
                        className="flex-1 rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => addRule("fileRules")}
                        className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg"
                      >
                        Add
                      </button>
                    </div>
                    {perms.fileRules.map((r) => (
                      <div key={r} className="flex items-center justify-between rounded-lg border border-line bg-canvas px-2.5 py-1 font-mono text-[11px]">
                        <span className="truncate text-ink-strong">{r}</span>
                        <button type="button" onClick={() => removeRule("fileRules", r)} className="text-ink-subtle hover:text-red-500">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Network access rules */}
              <div className="px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-strong">
                      <span>Network access rules</span>
                      <span className="rounded bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-ink-subtle border border-line">
                        {perms.networkRules.length}
                      </span>
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      Configure allowed and denied URLs for reading.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleSection("network")}
                    className="rounded-lg border border-line bg-canvas px-3 py-1 text-xs font-medium text-ink-strong hover:border-accent"
                  >
                    {openSection === "network" ? "Close" : "Open"}
                  </button>
                </div>
                {openSection === "network" && (
                  <div className="mt-2.5 space-y-2">
                    <div className="flex gap-1.5">
                      <input
                        value={newRule}
                        onChange={(e) => setNewRule(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") addRule("networkRules");
                        }}
                        placeholder="e.g. allow:docs.rs or deny:internal.local"
                        className="flex-1 rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => addRule("networkRules")}
                        className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg"
                      >
                        Add
                      </button>
                    </div>
                    {perms.networkRules.map((r) => (
                      <div key={r} className="flex items-center justify-between rounded-lg border border-line bg-canvas px-2.5 py-1 font-mono text-[11px]">
                        <span className="truncate text-ink-strong">{r}</span>
                        <button type="button" onClick={() => removeRule("networkRules", r)} className="text-ink-subtle hover:text-red-500">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Terminal commands */}
              <div className="px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-strong">
                      <span>Terminal commands</span>
                      <span className="rounded bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-ink-subtle border border-line">
                        {perms.terminalRules.length}
                      </span>
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      Configure allowed terminal commands.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleSection("terminal")}
                    className="rounded-lg border border-line bg-canvas px-3 py-1 text-xs font-medium text-ink-strong hover:border-accent"
                  >
                    {openSection === "terminal" ? "Close" : "Open"}
                  </button>
                </div>
                {openSection === "terminal" && (
                  <div className="mt-2.5 space-y-2">
                    <div className="flex gap-1.5">
                      <input
                        value={newRule}
                        onChange={(e) => setNewRule(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") addRule("terminalRules");
                        }}
                        placeholder="e.g. npm run build"
                        className="flex-1 rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => addRule("terminalRules")}
                        className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg"
                      >
                        Add
                      </button>
                    </div>
                    {perms.terminalRules.map((r) => (
                      <div key={r} className="flex items-center justify-between rounded-lg border border-line bg-canvas px-2.5 py-1 font-mono text-[11px]">
                        <span className="truncate text-ink-strong">{r}</span>
                        <button type="button" onClick={() => removeRule("terminalRules", r)} className="text-ink-subtle hover:text-red-500">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* MCP tools */}
              <div className="px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-ink-strong">MCP tools</div>
                    <div className="text-[11px] text-ink-muted">
                      Configure external tools via Model Context Protocol.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={perms.mcpEnabled}
                    onClick={() => setPerms((p) => ({ ...p, mcpEnabled: !p.mcpEnabled }))}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      perms.mcpEnabled ? "bg-accent" : "bg-line"
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        perms.mcpEnabled ? "translate-x-[18px]" : "translate-x-[3px]"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Plugin permissions */}
              <div className="px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-ink-strong">Plugin permissions</div>
                    <div className="text-[11px] text-ink-muted">
                      Changes plugins can make without asking.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={perms.pluginAutoApprove}
                    onClick={() =>
                      setPerms((p) => ({ ...p, pluginAutoApprove: !p.pluginAutoApprove }))
                    }
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      perms.pluginAutoApprove ? "bg-accent" : "bg-line"
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        perms.pluginAutoApprove ? "translate-x-[18px]" : "translate-x-[3px]"
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Plugins */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-ink-strong">Plugins</h4>
              <select
                value={perms.pluginScope}
                onChange={(e) =>
                  setPerms((p) => ({
                    ...p,
                    pluginScope: e.target.value as "all" | "project",
                  }))
                }
                className="rounded-lg border border-line bg-card px-2.5 py-1 text-xs text-ink-strong focus:border-accent focus:outline-none"
              >
                <option value="all">All Workspaces</option>
                <option value="project">This Project Only</option>
              </select>
            </div>
            <div className="rounded-xl border border-line bg-card/60 px-4 py-3 text-[11px] leading-relaxed text-ink-muted">
              <strong className="text-ink-strong">{installedPluginsCount} active plugins</strong> available for this project. Scope is currently set to{" "}
              <strong className="text-ink-strong">
                {perms.pluginScope === "all" ? "All Workspaces" : "This Project Only"}
              </strong>
              .
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-line bg-sidebar/40 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong hover:bg-hover"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-accent-fg shadow-sm hover:opacity-90"
          >
            Save Changes
          </button>
        </div>
      </div>
    </div>
  );
};
