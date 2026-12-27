import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";

const STORAGE_VAULT_NOTES_LEGACY = "eai_harness_vault_notes_v1";
const STORAGE_VAULT_ITEMS = "eai_harness_vault_items_v1";

export interface VaultNote {
  id: string;
  title: string;
  content: string;
  scope: string; // "__shared__" or project key
  updatedAt: number;
}

function makeId(): string {
  return `vn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function loadVaultNotesList(): VaultNote[] {
  try {
    const raw = localStorage.getItem(STORAGE_VAULT_ITEMS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item): item is VaultNote =>
            item &&
            typeof item === "object" &&
            typeof item.id === "string" &&
            typeof item.scope === "string" &&
            typeof item.content === "string"
        );
      }
    }

    // One-time migration from single-note map
    const legacyRaw = localStorage.getItem(STORAGE_VAULT_NOTES_LEGACY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (legacy && typeof legacy === "object") {
        const migrated: VaultNote[] = [];
        const now = Date.now();
        for (const [scope, content] of Object.entries(legacy)) {
          if (typeof content === "string" && content.trim()) {
            migrated.push({
              id: makeId(),
              title: scope === "__shared__" ? "Shared Credentials" : "Project Credentials",
              content,
              scope,
              updatedAt: now,
            });
          }
        }
        if (migrated.length > 0) {
          saveVaultNotesList(migrated);
        }
        return migrated;
      }
    }
    return [];
  } catch {
    return [];
  }
}

export function saveVaultNotesList(notes: VaultNote[]): void {
  try {
    localStorage.setItem(STORAGE_VAULT_ITEMS, JSON.stringify(notes));
  } catch {
    // ignore storage errors
  }
}

export function buildVaultSummaryForPrompt(projectPath?: string): string {
  const all = loadVaultNotesList();
  const key = !projectPath || projectPath === "." ? "public" : projectPath;
  const projectNotes = all.filter((n) => n.scope === key && n.content.trim());
  const sharedNotes = all.filter((n) => n.scope === "__shared__" && n.content.trim());

  if (projectNotes.length === 0 && sharedNotes.length === 0) {
    return `\n\nCredentials Vault: Electron AI Harness includes a built-in Credentials Vault where the user can store separate notes for SSH details, FTP logins, WordPress App Passwords, API keys, or .env snippets and reuse them across every chat in the project. The vault is currently empty. Whenever you need credentials, warn the user NOT to paste raw secrets into chat and include the exact token [[OPEN_VAULT]] on its own line so the harness renders a clickable "Add Credential" button for them.`;
  }

  const blocks: string[] = [];
  if (projectNotes.length > 0) {
    blocks.push(
      `[Project Vault: ${key}]\n` +
        projectNotes
          .map((n) => `### ${n.title.trim() || "Untitled Note"}\n${n.content.trim()}`)
          .join("\n\n")
    );
  }
  if (sharedNotes.length > 0) {
    blocks.push(
      `[Shared Vault — All Projects]\n` +
        sharedNotes
          .map((n) => `### ${n.title.trim() || "Untitled Note"}\n${n.content.trim()}`)
          .join("\n\n")
    );
  }
  return `\n\nCredentials Vault (stored locally as separate notes in Electron AI Harness — use these when requested, and never print raw secrets needlessly. If a needed credential is missing from these notes, warn the user NOT to paste it in chat and include [[OPEN_VAULT]] on its own line to show the "Add Credential" button):\n${blocks.join("\n\n")}`;
}

export const CredentialsVaultModal: React.FC<{
  open: boolean;
  projectPath?: string;
  projectLabel?: string;
  onClose: () => void;
  onInsertReference?: (text: string) => void;
}> = ({ open, projectPath = "public", projectLabel = "Public", onClose, onInsertReference }) => {
  const key = !projectPath || projectPath === "." ? "public" : projectPath;
  const [notes, setNotes] = useState<VaultNote[]>(() => loadVaultNotesList());
  const [tab, setTab] = useState<"project" | "shared">("project");
  const [masked, setMasked] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Popup editor state (null = closed)
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [draftScope, setDraftScope] = useState<string>(key);
  const [draftMasked, setDraftMasked] = useState(false);

  const activeScope = tab === "shared" ? "__shared__" : key;

  const visibleNotes = useMemo(
    () =>
      notes
        .filter((n) => n.scope === activeScope)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [notes, activeScope]
  );

  if (!open) return null;

  const persist = (next: VaultNote[]) => {
    setNotes(next);
    saveVaultNotesList(next);
  };

  const openNewNotePopup = () => {
    setEditingId(null);
    setDraftTitle("");
    setDraftContent("");
    setDraftScope(activeScope);
    setDraftMasked(false);
    setEditorOpen(true);
  };

  const openEditNotePopup = (note: VaultNote) => {
    setEditingId(note.id);
    setDraftTitle(note.title);
    setDraftContent(note.content);
    setDraftScope(note.scope);
    setDraftMasked(false);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingId(null);
  };

  const handleSaveDraft = () => {
    const trimmedTitle = draftTitle.trim();
    const content = draftContent;
    if (!trimmedTitle && !content.trim()) {
      closeEditor();
      return;
    }

    const now = Date.now();
    if (editingId) {
      const next = notes.map((n) =>
        n.id === editingId
          ? { ...n, title: trimmedTitle || "Untitled Note", content, scope: draftScope, updatedAt: now }
          : n
      );
      persist(next);
    } else {
      const created: VaultNote = {
        id: makeId(),
        title: trimmedTitle || "Untitled Note",
        content,
        scope: draftScope,
        updatedAt: now,
      };
      persist([created, ...notes]);
    }
    setTab(draftScope === "__shared__" ? "shared" : "project");
    closeEditor();
  };

  const handleDeleteNote = (id: string) => {
    persist(notes.filter((n) => n.id !== id));
    setConfirmDeleteId(null);
    if (editingId === id) {
      closeEditor();
    }
  };

  const handleCopy = async (id: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1200);
    } catch {
      // ignore
    }
  };

  return (
    <>
      {/* Main Vault List Modal */}
      <div
        className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-5"
        onClick={onClose}
      >
        <div
          className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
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
                  Separate local notes for SSH, FTP, WordPress, or API keys — connected to every chat in{" "}
                  <strong className="text-ink-strong">{tab === "shared" ? "all projects" : projectLabel}</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
              aria-label="Close vault"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scope Tabs & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 bg-sidebar/40 px-5 py-2.5">
            <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setTab("project");
                  setConfirmDeleteId(null);
                }}
                className={`rounded-md px-2.5 py-1 transition ${
                  tab === "project"
                    ? "bg-card font-medium text-ink-strong shadow-sm"
                    : "text-ink-muted hover:text-ink-strong"
                }`}
              >
                {projectLabel} ({notes.filter((n) => n.scope === key).length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("shared");
                  setConfirmDeleteId(null);
                }}
                className={`rounded-md px-2.5 py-1 transition ${
                  tab === "shared"
                    ? "bg-card font-medium text-ink-strong shadow-sm"
                    : "text-ink-muted hover:text-ink-strong"
                }`}
              >
                Shared ({notes.filter((n) => n.scope === "__shared__").length})
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMasked((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-[11px] font-medium text-ink-strong hover:border-accent"
                title={masked ? "Show note previews" : "Blur note previews"}
              >
                {masked ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{masked ? "Reveal" : "Hide"}</span>
              </button>
              <button
                type="button"
                onClick={openNewNotePopup}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[11px] font-medium text-accent-fg shadow-sm hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Credential</span>
              </button>
            </div>
          </div>

          {/* Notes List */}
          <div className="flex-1 overflow-y-auto p-4">
            {visibleNotes.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-canvas/50 px-6 py-12 text-center">
                <FileText className="mb-2.5 h-8 w-8 text-ink-subtle" />
                <p className="text-sm font-medium text-ink-strong">
                  No notes in {tab === "shared" ? "Shared Vault" : projectLabel} yet
                </p>
                <p className="mt-1 max-w-xs text-[11px] text-ink-muted">
                  Click Credential to save an SSH login, WordPress App Password, FTP info, or API key note in its own popup.
                </p>
                <button
                  type="button"
                  onClick={openNewNotePopup}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-accent-fg shadow-sm hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Credential</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {visibleNotes.map((note) => {
                  const preview = note.content.trim().split("\n")[0] || "Empty note";
                  const label = note.title.trim() || "Untitled Note";
                  return (
                    <div
                      key={note.id}
                      onClick={() => openEditNotePopup(note)}
                      className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-canvas/70 px-3.5 py-3 transition hover:border-accent/60 hover:bg-canvas"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-accent" />
                          <span className="truncate text-xs font-semibold text-ink-strong">
                            {label}
                          </span>
                        </div>
                        <p
                          className={`mt-1 truncate pl-5 font-mono text-[11px] text-ink-muted ${
                            masked ? "blur-[3px] select-none" : ""
                          }`}
                        >
                          {preview}
                        </p>
                      </div>

                      <div
                        className="flex shrink-0 items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {onInsertReference && note.content.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              onInsertReference(
                                note.scope === "__shared__"
                                  ? `[Use credentials from my Shared Vault note: "${label}"]`
                                  : `[Use credentials from my ${projectLabel} Vault note: "${label}"]`
                              );
                              onClose();
                            }}
                            className="rounded-lg border border-line bg-card px-2 py-1 text-[10px] font-medium text-accent hover:border-accent"
                            title="Insert reference into chat"
                          >
                            Use
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditNotePopup(note)}
                          className="rounded-lg p-1.5 text-ink-muted hover:bg-hover hover:text-ink-strong"
                          title="Edit note"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(note.id, note.content)}
                          disabled={!note.content}
                          className="rounded-lg p-1.5 text-ink-muted hover:bg-hover hover:text-ink-strong disabled:opacity-40"
                          title="Copy note content"
                        >
                          {copiedId === note.id ? (
                            <Check className="h-3.5 w-3.5 text-accent" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirmDeleteId === note.id) {
                              handleDeleteNote(note.id);
                            } else {
                              setConfirmDeleteId(note.id);
                            }
                          }}
                          className={`rounded-lg px-1.5 py-1 text-[10px] transition ${
                            confirmDeleteId === note.id
                              ? "bg-red-500/15 font-medium text-red-500"
                              : "text-ink-muted hover:bg-hover hover:text-red-500"
                          }`}
                          title={confirmDeleteId === note.id ? "Click again to confirm delete" : "Delete note"}
                        >
                          {confirmDeleteId === note.id ? "Confirm?" : <Trash2 className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-2 border-t border-line bg-sidebar/40 px-5 py-3">
            <span className="text-[11px] text-ink-muted">
              Stored locally · {notes.length} {notes.length === 1 ? "note" : "notes"} total
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-accent-fg shadow-sm hover:opacity-90"
            >
              Done
            </button>
          </div>
        </div>
      </div>

      {/* Separate Popup Modal for New / Edit Note */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px] sm:p-5"
          onClick={closeEditor}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Popup Header */}
            <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3.5">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-accent" />
                <h4 className="text-sm font-semibold text-ink-strong">
                  {editingId ? "Edit Credential" : "New Credential"}
                </h4>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                className="rounded-lg p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                aria-label="Close note popup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Popup Body */}
            <div className="flex min-h-0 flex-1 flex-col gap-3 p-5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-ink-muted">
                  Note Title
                </label>
                <input
                  type="text"
                  autoFocus
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="e.g. Hostinger SSH, WordPress Admin, Stripe API"
                  className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDraftScope(key)}
                    className={`rounded-md px-2.5 py-1 transition ${
                      draftScope !== "__shared__"
                        ? "bg-card font-medium text-ink-strong shadow-sm"
                        : "text-ink-muted hover:text-ink-strong"
                    }`}
                  >
                    {projectLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftScope("__shared__")}
                    className={`rounded-md px-2.5 py-1 transition ${
                      draftScope === "__shared__"
                        ? "bg-card font-medium text-ink-strong shadow-sm"
                        : "text-ink-muted hover:text-ink-strong"
                    }`}
                  >
                    Shared (All Projects)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setDraftMasked((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-strong hover:border-accent"
                >
                  {draftMasked ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  <span>{draftMasked ? "Reveal" : "Hide"}</span>
                </button>
              </div>

              <div className="flex min-h-0 flex-1 flex-col">
                <label className="mb-1 block text-[11px] font-medium text-ink-muted">
                  Credentials Note
                </label>
                <textarea
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  spellCheck={false}
                  rows={9}
                  placeholder={`Paste any SSH details, FTP info, WordPress App Password, or .env snippet...\n\nExample:\nHost: 89.117.27.29\nPort: 65002\nUser: u898495121\nSSH Key: ~/.ssh/id_ed25519\nWeb Root: /home/u898495121/domains/`}
                  className={`min-h-[180px] flex-1 w-full resize-none rounded-xl border border-line bg-canvas p-3.5 font-mono text-xs leading-relaxed text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none ${
                    draftMasked ? "blur-sm select-none" : ""
                  }`}
                />
              </div>
            </div>

            {/* Popup Footer */}
            <div className="flex items-center justify-between gap-2 border-t border-line bg-sidebar/40 px-5 py-3">
              <div>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      if (confirmDeleteId === editingId) {
                        handleDeleteNote(editingId);
                      } else {
                        setConfirmDeleteId(editingId);
                      }
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs transition ${
                      confirmDeleteId === editingId
                        ? "bg-red-500/15 font-medium text-red-500"
                        : "text-ink-muted hover:bg-hover hover:text-red-500"
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{confirmDeleteId === editingId ? "Confirm Delete?" : "Delete"}</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeEditor}
                  className="rounded-lg border border-line bg-canvas px-3.5 py-1.5 text-xs font-medium text-ink-strong hover:bg-hover"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-accent-fg shadow-sm hover:opacity-90"
                >
                  {editingId ? "Save Changes" : "Save Credential"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
