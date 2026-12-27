import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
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
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const initial = loadVaultNotesList();
    return initial.find((n) => n.scope === key)?.id ?? initial[0]?.id ?? null;
  });
  const [masked, setMasked] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeScope = tab === "shared" ? "__shared__" : key;

  const visibleNotes = useMemo(
    () =>
      notes
        .filter((n) => n.scope === activeScope)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [notes, activeScope]
  );

  const activeNote = useMemo(
    () => visibleNotes.find((n) => n.id === selectedId) ?? visibleNotes[0] ?? null,
    [visibleNotes, selectedId]
  );

  if (!open) return null;

  const persist = (next: VaultNote[], showToast = true) => {
    setNotes(next);
    saveVaultNotesList(next);
    if (showToast) {
      setSavedToast(true);
      window.setTimeout(() => setSavedToast(false), 1100);
    }
  };

  const handleCreateNote = () => {
    const note: VaultNote = {
      id: makeId(),
      title: "",
      content: "",
      scope: activeScope,
      updatedAt: Date.now(),
    };
    const next = [note, ...notes];
    persist(next, false);
    setSelectedId(note.id);
    setConfirmDeleteId(null);
  };

  const handleUpdateActive = (patch: Partial<Pick<VaultNote, "title" | "content" | "scope">>) => {
    if (!activeNote) return;
    const next = notes.map((n) =>
      n.id === activeNote.id ? { ...n, ...patch, updatedAt: Date.now() } : n
    );
    persist(next, true);
    if (patch.scope) {
      setTab(patch.scope === "__shared__" ? "shared" : "project");
      setSelectedId(activeNote.id);
    }
  };

  const handleDeleteNote = (id: string) => {
    const next = notes.filter((n) => n.id !== id);
    persist(next, false);
    setConfirmDeleteId(null);
    if (activeNote?.id === id) {
      const remaining = next.filter((n) => n.scope === activeScope);
      setSelectedId(remaining[0]?.id ?? null);
    }
  };

  const handleCopy = async () => {
    if (!activeNote?.content) return;
    try {
      await navigator.clipboard.writeText(activeNote.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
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
        className="flex h-[82vh] max-h-[640px] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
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
                Save separate notes for SSH, FTP, WordPress, or API keys — auto-saved locally and connected to{" "}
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

        {/* Scope Tabs & New Note */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 bg-sidebar/40 px-4 py-2.5">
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

          <button
            type="button"
            onClick={handleCreateNote}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[11px] font-medium text-accent-fg shadow-sm hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Note</span>
          </button>
        </div>

        {/* Body: Notes List + Editor */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Left Notes List */}
          <div className="max-h-40 shrink-0 overflow-y-auto border-b border-line/70 bg-sidebar/30 p-2 sm:max-h-none sm:w-56 sm:border-b-0 sm:border-r">
            {visibleNotes.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-3 py-6 text-center">
                <FileText className="mb-2 h-6 w-6 text-ink-subtle" />
                <p className="text-[11px] text-ink-muted">No notes yet</p>
                <button
                  type="button"
                  onClick={handleCreateNote}
                  className="mt-2 text-[11px] font-medium text-accent hover:underline"
                >
                  + Create first note
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                {visibleNotes.map((note) => {
                  const isActive = activeNote?.id === note.id;
                  const preview = note.content.trim().split("\n")[0] || "Empty note";
                  return (
                    <div
                      key={note.id}
                      onClick={() => {
                        setSelectedId(note.id);
                        setConfirmDeleteId(null);
                      }}
                      className={`group flex cursor-pointer items-start justify-between gap-1.5 rounded-lg px-2.5 py-2 transition ${
                        isActive
                          ? "bg-card text-ink-strong ring-1 ring-line"
                          : "text-ink-muted hover:bg-hover hover:text-ink-strong"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-ink-strong">
                          {note.title.trim() || "Untitled Note"}
                        </div>
                        <div
                          className={`truncate text-[10px] text-ink-subtle ${
                            masked ? "blur-[3px] select-none" : ""
                          }`}
                        >
                          {preview}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirmDeleteId === note.id) {
                            handleDeleteNote(note.id);
                          } else {
                            setConfirmDeleteId(note.id);
                          }
                        }}
                        className={`shrink-0 rounded p-1 transition ${
                          confirmDeleteId === note.id
                            ? "bg-red-500/15 text-red-500"
                            : "text-ink-subtle opacity-0 hover:text-red-500 group-hover:opacity-100"
                        }`}
                        title={confirmDeleteId === note.id ? "Click again to delete" : "Delete note"}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Editor */}
          <div className="flex min-h-0 flex-1 flex-col p-4">
            {activeNote ? (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    value={activeNote.title}
                    onChange={(e) => handleUpdateActive({ title: e.target.value })}
                    placeholder="Note title (e.g. Hostinger SSH, WordPress Admin)"
                    className="min-w-[180px] flex-1 bg-transparent text-sm font-semibold text-ink-strong placeholder:text-ink-subtle focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    {savedToast && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent">
                        <Check className="h-3 w-3" />
                        Saved
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateActive({
                          scope: activeNote.scope === "__shared__" ? key : "__shared__",
                        })
                      }
                      className="rounded-lg border border-line bg-canvas px-2 py-1 text-[10px] font-medium text-ink-muted hover:border-accent hover:text-ink-strong"
                      title="Move note between this project and Shared"
                    >
                      {activeNote.scope === "__shared__" ? `Move to ${projectLabel}` : "Make Shared"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMasked((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-2 py-1 text-[11px] font-medium text-ink-strong hover:border-accent"
                      title={masked ? "Reveal note text" : "Blur note text for privacy"}
                    >
                      {masked ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      <span className="hidden sm:inline">{masked ? "Reveal" : "Hide"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      disabled={!activeNote.content}
                      className="rounded-lg border border-line bg-canvas p-1.5 text-ink-muted hover:text-ink-strong disabled:opacity-40"
                      title="Copy note content"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-accent" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirmDeleteId === activeNote.id) {
                          handleDeleteNote(activeNote.id);
                        } else {
                          setConfirmDeleteId(activeNote.id);
                        }
                      }}
                      className={`rounded-lg border px-2 py-1 text-[11px] transition ${
                        confirmDeleteId === activeNote.id
                          ? "border-red-500/40 bg-red-500/15 font-medium text-red-500"
                          : "border-line bg-canvas text-ink-muted hover:text-red-500"
                      }`}
                      title="Delete this note"
                    >
                      {confirmDeleteId === activeNote.id ? "Confirm?" : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                <textarea
                  value={activeNote.content}
                  onChange={(e) => handleUpdateActive({ content: e.target.value })}
                  spellCheck={false}
                  placeholder={`Paste credentials, SSH snippets, FTP info, WordPress App Passwords, or .env notes here...\n\nExample:\nHost: 89.117.27.29\nPort: 65002\nUser: u898495121\nSSH Key: ~/.ssh/id_ed25519\nWeb Root: /home/u898495121/domains/`}
                  className={`min-h-0 flex-1 w-full resize-none rounded-xl border border-line bg-canvas p-3.5 font-mono text-xs leading-relaxed text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none ${
                    masked ? "blur-sm select-none" : ""
                  }`}
                />
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-line bg-canvas/50 p-6 text-center">
                <KeyRound className="mb-2.5 h-8 w-8 text-ink-subtle" />
                <p className="text-sm font-medium text-ink-strong">Create a separate credential note</p>
                <p className="mt-1 max-w-xs text-[11px] text-ink-muted">
                  Keep each server, WordPress site, FTP login, or API key in its own note so it stays organized and reusable across chats.
                </p>
                <button
                  type="button"
                  onClick={handleCreateNote}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-accent-fg shadow-sm hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New Note</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-line bg-sidebar/40 px-5 py-3">
          <span className="text-[11px] text-ink-muted">
            Auto-saved locally · {notes.length} {notes.length === 1 ? "note" : "notes"} total
          </span>
          <div className="flex items-center gap-2">
            {onInsertReference && activeNote && activeNote.content.trim() && (
              <button
                type="button"
                onClick={() => {
                  const label = activeNote.title.trim() || "Untitled Note";
                  onInsertReference(
                    activeNote.scope === "__shared__"
                      ? `[Use credentials from my Shared Vault note: "${label}"]`
                      : `[Use credentials from my ${projectLabel} Vault note: "${label}"]`
                  );
                  onClose();
                }}
                className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-accent hover:border-accent"
              >
                Reference in Chat
              </button>
            )}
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
    </div>
  );
};
