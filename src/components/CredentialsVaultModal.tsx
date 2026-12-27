import React, { useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, Trash2, X } from "lucide-react";

const STORAGE_VAULT_NOTES = "eai_harness_vault_notes_v1";

export type VaultNotesMap = Record<string, string>;

export function loadVaultNotes(): VaultNotesMap {
  try {
    const raw = localStorage.getItem(STORAGE_VAULT_NOTES);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as VaultNotesMap) : {};
  } catch {
    return {};
  }
}

export function saveVaultNotes(notes: VaultNotesMap): void {
  try {
    localStorage.setItem(STORAGE_VAULT_NOTES, JSON.stringify(notes));
  } catch {
    // ignore storage errors
  }
}

export function buildVaultSummaryForPrompt(projectPath?: string): string {
  const notes = loadVaultNotes();
  const key = !projectPath || projectPath === "." ? "public" : projectPath;
  const projectNote = (notes[key] ?? "").trim();
  const sharedNote = (notes["__shared__"] ?? "").trim();

  if (!projectNote && !sharedNote) {
    return `\n\nCredentials Vault: Electron AI Harness includes a built-in note-style Credentials Vault where the user can paste SSH details, FTP logins, WordPress App Passwords, API keys, or .env notes once and reuse them across every chat in the project. The vault is currently empty. Whenever you need credentials, warn the user NOT to paste raw secrets into chat and include the exact token [[OPEN_VAULT]] on its own line so the harness renders a clickable "Add Credential" button for them.`;
  }

  const blocks: string[] = [];
  if (projectNote) {
    blocks.push(`[Project Vault: ${key}]\n${projectNote}`);
  }
  if (sharedNote) {
    blocks.push(`[Shared Vault — All Projects]\n${sharedNote}`);
  }
  return `\n\nCredentials Vault (stored locally by the user in Electron AI Harness — use these when requested, and never print raw secrets needlessly):\n${blocks.join("\n\n")}`;
}

export const CredentialsVaultModal: React.FC<{
  open: boolean;
  projectPath?: string;
  projectLabel?: string;
  onClose: () => void;
  onInsertReference?: (text: string) => void;
}> = ({ open, projectPath = "public", projectLabel = "Public", onClose, onInsertReference }) => {
  const key = !projectPath || projectPath === "." ? "public" : projectPath;
  const [notes, setNotes] = useState<VaultNotesMap>(() => loadVaultNotes());
  const [tab, setTab] = useState<"project" | "shared">("project");
  const [masked, setMasked] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const activeKey = tab === "shared" ? "__shared__" : key;
  const currentText = notes[activeKey] ?? "";

  const handleChange = (val: string) => {
    const next = { ...notes, [activeKey]: val };
    setNotes(next);
    saveVaultNotes(next);
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1200);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // ignore
    }
  };

  const handleClear = () => {
    if (!currentText.trim()) return;
    handleChange("");
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex h-[78vh] max-h-[620px] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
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
                Just paste like a note — auto-saved locally and connected to every chat in{" "}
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

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 bg-sidebar/40 px-5 py-2.5">
          <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setTab("project")}
              className={`rounded-md px-2.5 py-1 transition ${
                tab === "project"
                  ? "bg-card font-medium text-ink-strong shadow-sm"
                  : "text-ink-muted hover:text-ink-strong"
              }`}
            >
              {projectLabel}
            </button>
            <button
              type="button"
              onClick={() => setTab("shared")}
              className={`rounded-md px-2.5 py-1 transition ${
                tab === "shared"
                  ? "bg-card font-medium text-ink-strong shadow-sm"
                  : "text-ink-muted hover:text-ink-strong"
              }`}
            >
              Shared (All Projects)
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {savedToast && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent">
                <Check className="h-3 w-3" />
                Saved
              </span>
            )}
            <button
              type="button"
              onClick={() => setMasked((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-strong hover:border-accent"
              title={masked ? "Reveal note text" : "Blur note text for privacy"}
            >
              {masked ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span>{masked ? "Reveal" : "Hide"}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              disabled={!currentText}
              className="rounded-lg border border-line bg-canvas p-1.5 text-ink-muted hover:text-ink-strong disabled:opacity-40"
              title="Copy vault note"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-accent" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={!currentText}
              className="rounded-lg border border-line bg-canvas p-1.5 text-ink-muted hover:text-red-500 disabled:opacity-40"
              title="Clear note"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Big Note Area */}
        <div className="flex-1 p-5">
          <textarea
            value={currentText}
            onChange={(e) => handleChange(e.target.value)}
            spellCheck={false}
            placeholder={`Paste any credentials, SSH snippets, FTP info, WordPress App Passwords, or .env notes here...\n\nExample:\nHost: 89.117.27.29\nPort: 65002\nUser: u898495121\nSSH Key: ~/.ssh/uchit_hostinger\nWeb Root: /home/u898495121/domains/`}
            className={`h-full w-full resize-none rounded-xl border border-line bg-canvas p-4 font-mono text-xs leading-relaxed text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none ${
              masked ? "blur-sm select-none" : ""
            }`}
          />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-line bg-sidebar/40 px-5 py-3">
          <span className="text-[11px] text-ink-muted">
            Auto-saved locally · {currentText.length} chars
          </span>
          <div className="flex items-center gap-2">
            {onInsertReference && currentText.trim() && (
              <button
                type="button"
                onClick={() => {
                  onInsertReference(
                    tab === "shared"
                      ? `[Use credentials from my Shared Vault]`
                      : `[Use credentials from my ${projectLabel} Vault]`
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
