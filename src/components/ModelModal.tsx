import React, { useState } from "react";
import { Plus, Trash2, X, Cpu, Globe, FolderOpen } from "lucide-react";
import { MODEL_PRESETS, type ModelProfile, type ProviderKind } from "../types";
import { uid } from "../bridge";

interface ModelModalProps {
  open: boolean;
  models: ModelProfile[];
  activeModelId: string;
  workspacePath: string;
  onClose: () => void;
  onSelectModel: (id: string) => void;
  onAddModel: (model: ModelProfile) => void;
  onRemoveModel: (id: string) => void;
  onWorkspaceChange: (path: string) => void;
}

export const ModelModal: React.FC<ModelModalProps> = ({
  open,
  models,
  activeModelId,
  workspacePath,
  onClose,
  onSelectModel,
  onAddModel,
  onRemoveModel,
  onWorkspaceChange,
}) => {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProviderKind>("open_ai_compat");
  const [modelPath, setModelPath] = useState("models/");
  const [baseUrl, setBaseUrl] = useState("http://localhost:11434/v1");
  const [modelId, setModelId] = useState("");
  const [apiKey, setApiKey] = useState("");

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const newModel: ModelProfile = {
      id: uid(),
      name: name.trim(),
      subtitle:
        kind === "local_gguf"
          ? "Local GGUF · llama.cpp"
          : `OpenAI-compat · ${baseUrl.replace(/^https?:\/\//, "").split("/")[0]}`,
      kind,
      model_path: kind === "local_gguf" ? modelPath.trim() : undefined,
      base_url: baseUrl.trim() || undefined,
      model_id: modelId.trim() || name.trim(),
      api_key: apiKey.trim() || undefined,
      bundled: false,
      context_length: kind === "local_gguf" ? 8192 : 32768,
    };

    onAddModel(newModel);
    onSelectModel(newModel.id);
    setName("");
    setModelId("");
    setApiKey("");
  };

  const applyPreset = (preset: Omit<ModelProfile, "id">) => {
    setName(preset.name);
    setKind(preset.kind);
    setModelPath(preset.model_path ?? "models/");
    setBaseUrl(preset.base_url ?? "");
    setModelId(preset.model_id ?? "");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-surface-border bg-surface-elevated shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-surface-border px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">Models & Workspace</h2>
            <p className="mt-0.5 text-xs text-ink-subtle">
              Run Electron AI locally or plug in any GGUF or OpenAI-compatible model.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted transition hover:bg-surface-hover hover:text-ink"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-5 overflow-y-auto p-5">
          {/* Workspace */}
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
              <FolderOpen className="h-3.5 w-3.5" />
              Workspace root
            </label>
            <input
              type="text"
              value={workspacePath}
              onChange={(e) => onWorkspaceChange(e.target.value)}
              placeholder="/path/to/your/project"
              className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 font-mono text-xs text-ink outline-none focus:border-accent"
            />
          </div>

          {/* Installed models */}
          <div>
            <h3 className="mb-2 text-xs font-medium text-ink-muted">Available models</h3>
            <div className="space-y-1.5">
              {models.map((m) => {
                const active = m.id === activeModelId;
                return (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 transition ${
                      active
                        ? "border-accent/50 bg-accent-soft"
                        : "border-surface-border bg-surface hover:bg-surface-hover"
                    }`}
                  >
                    <button
                      onClick={() => onSelectModel(m.id)}
                      className="flex flex-1 items-center gap-2.5 text-left"
                    >
                      {m.kind === "local_gguf" ? (
                        <Cpu className="h-4 w-4 text-accent" />
                      ) : (
                        <Globe className="h-4 w-4 text-ink-muted" />
                      )}
                      <div>
                        <div className="flex items-center gap-2 text-xs font-medium text-ink">
                          {m.name}
                          {m.bundled && (
                            <span className="rounded bg-surface-hover px-1.5 py-0.5 text-[10px] font-normal text-ink-muted">
                              Built-in
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-ink-subtle">{m.subtitle}</div>
                      </div>
                    </button>
                    {!m.bundled && (
                      <button
                        onClick={() => onRemoveModel(m.id)}
                        className="rounded-lg p-1.5 text-ink-subtle transition hover:bg-surface-hover hover:text-red-400"
                        aria-label={`Remove ${m.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Add model */}
          <form onSubmit={handleSubmit} className="space-y-3 border-t border-surface-border pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-medium text-ink-muted">Add a model</h3>
              <div className="flex gap-1.5">
                {MODEL_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="rounded-md border border-surface-border bg-surface px-2 py-1 text-[10px] text-ink-muted transition hover:border-ink-subtle hover:text-ink"
                  >
                    {preset.name.split(" ")[0]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Display name (e.g. Qwen 2.5 Coder)"
                className="rounded-lg border border-surface-border bg-surface px-3 py-2 text-xs text-ink outline-none focus:border-accent"
                required
              />
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as ProviderKind)}
                className="rounded-lg border border-surface-border bg-surface px-3 py-2 text-xs text-ink outline-none focus:border-accent"
              >
                <option value="open_ai_compat">OpenAI-compatible API</option>
                <option value="local_gguf">Local GGUF (llama.cpp)</option>
              </select>
            </div>

            {kind === "local_gguf" && (
              <input
                type="text"
                value={modelPath}
                onChange={(e) => setModelPath(e.target.value)}
                placeholder="Path to .gguf weights"
                className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 font-mono text-xs text-ink outline-none focus:border-accent"
              />
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={
                  kind === "local_gguf"
                    ? "Optional llama-server URL"
                    : "Base URL (http://.../v1)"
                }
                className="rounded-lg border border-surface-border bg-surface px-3 py-2 font-mono text-xs text-ink outline-none focus:border-accent"
              />
              <input
                type="text"
                value={modelId}
                onChange={(e) => setModelId(e.target.value)}
                placeholder="Model ID (e.g. qwen2.5-coder:7b)"
                className="rounded-lg border border-surface-border bg-surface px-3 py-2 font-mono text-xs text-ink outline-none focus:border-accent"
              />
            </div>

            {kind === "open_ai_compat" && (
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="API key (optional for Ollama / LM Studio)"
                className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 font-mono text-xs text-ink outline-none focus:border-accent"
              />
            )}

            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-medium text-surface transition hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              Add model
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
