import React, { useMemo, useRef, useState } from "react";
import {
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  LayoutGrid,
  List,
  MessageSquare,
  Music,
  Paperclip,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { PreviewMediaItem } from "./MediaPreviewModal";
import {
  classifyLibraryKind,
  deleteLibraryItem,
  formatBytes,
  toggleLibraryFavorite,
  upsertLibraryItem,
  type LibraryItem,
  type LibraryKind,
} from "../libraryStore";

type FilterTab = "all" | "favorites" | "image" | "doc" | "sheet" | "pdf" | "video" | "audio" | "code";

const KIND_META: Record<
  LibraryKind,
  { label: string; color: string; bg: string; icon: React.ComponentType<{ className?: string }> }
> = {
  image: { label: "Image", color: "text-sky-500", bg: "bg-sky-500/12", icon: ImageIcon },
  video: { label: "Video", color: "text-violet-500", bg: "bg-violet-500/12", icon: Film },
  audio: { label: "Audio", color: "text-pink-500", bg: "bg-pink-500/12", icon: Music },
  pdf: { label: "PDF", color: "text-red-500", bg: "bg-red-500/12", icon: FileText },
  sheet: { label: "Sheet", color: "text-emerald-500", bg: "bg-emerald-500/12", icon: FileSpreadsheet },
  doc: { label: "Doc", color: "text-blue-500", bg: "bg-blue-500/12", icon: FileText },
  markdown: { label: "Markdown", color: "text-amber-500", bg: "bg-amber-500/12", icon: FileText },
  code: { label: "Code", color: "text-cyan-500", bg: "bg-cyan-500/12", icon: FileCode2 },
  folder: { label: "Folder", color: "text-orange-500", bg: "bg-orange-500/12", icon: Folder },
  file: { label: "File", color: "text-ink-muted", bg: "bg-hover", icon: FileText },
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read text"));
    reader.readAsText(file);
  });
}

function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export const LibraryView: React.FC<{
  items: LibraryItem[];
  onRefresh: () => void;
  onPreview: (item: PreviewMediaItem) => void;
  onAttachToChat: (item: LibraryItem) => void;
  onOpenConversation: (conversationId: string) => void;
}> = ({ items, onRefresh, onPreview, onAttachToChat, onOpenConversation }) => {
  const [tab, setTab] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [toast, setToast] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const counts = useMemo(() => {
    const c: Record<FilterTab, number> = {
      all: items.length,
      favorites: 0,
      image: 0,
      doc: 0,
      sheet: 0,
      pdf: 0,
      video: 0,
      audio: 0,
      code: 0,
    };
    for (const it of items) {
      if (it.favorite) c.favorites++;
      if (it.kind === "image") c.image++;
      else if (it.kind === "doc" || it.kind === "markdown" || it.kind === "file" || it.kind === "folder") c.doc++;
      else if (it.kind === "sheet") c.sheet++;
      else if (it.kind === "pdf") c.pdf++;
      else if (it.kind === "video") c.video++;
      else if (it.kind === "audio") c.audio++;
      else if (it.kind === "code") c.code++;
    }
    return c;
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (tab === "favorites" && !it.favorite) return false;
      if (tab === "doc") {
        if (!["doc", "markdown", "file", "folder"].includes(it.kind)) return false;
      } else if (tab !== "all" && tab !== "favorites" && it.kind !== tab) {
        return false;
      }
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.kind.toLowerCase().includes(q) ||
        it.source.toLowerCase().includes(q)
      );
    });
  }, [items, tab, search]);

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    let added = 0;
    let skipped = 0;
    for (const file of Array.from(fileList)) {
      const kind = classifyLibraryKind(file.name, file.type);
      const isTextLike = kind === "code" || kind === "markdown" || (kind === "doc" && file.type.startsWith("text/")) || file.name.endsWith(".csv") || file.name.endsWith(".tsv");
      let dataUrl: string | undefined;
      let textContent: string | undefined;
      try {
        if (isTextLike && file.size <= 2 * 1024 * 1024) {
          textContent = await readFileAsText(file);
        }
        // Keep previews for reasonable sizes (IndexedDB handles large files safely)
        if (file.size <= 50 * 1024 * 1024) {
          dataUrl = await readFileAsDataUrl(file);
        }
      } catch {
        // fallback to metadata-only record
      }
      const { isDuplicate } = await upsertLibraryItem({
        name: file.name,
        kind,
        source: "uploaded",
        sizeLabel: formatBytes(file.size),
        sizeBytes: file.size,
        mime: file.type || undefined,
        dataUrl,
        textContent,
        ignoreDeletedTombstone: true,
      });
      if (isDuplicate) skipped++;
      else added++;
    }
    onRefresh();
    if (skipped > 0 && added > 0) {
      showToast(`Added ${added} file${added === 1 ? "" : "s"} · ${skipped} duplicate${skipped === 1 ? "" : "s"} skipped`);
    } else if (skipped > 0) {
      showToast(`${skipped} duplicate${skipped === 1 ? "" : "s"} already in Library — skipped`);
    } else {
      showToast(`Added ${added} file${added === 1 ? "" : "s"} to Library`);
    }
  };

  const openItemPreview = (it: LibraryItem) => {
    const mediaUrl = it.dataUrl || it.url || "";
    if (it.kind === "image" && mediaUrl) {
      onPreview({ kind: "image", url: mediaUrl, label: it.name, filename: it.name });
      return;
    }
    if (it.kind === "video" && mediaUrl) {
      onPreview({ kind: "video", url: mediaUrl, label: it.name, filename: it.name });
      return;
    }
    if (it.kind === "audio" && mediaUrl) {
      onPreview({ kind: "audio", url: mediaUrl, label: it.name, filename: it.name });
      return;
    }
    if (it.kind === "pdf" && mediaUrl) {
      onPreview({ kind: "pdf", url: mediaUrl, label: it.name, filename: it.name });
      return;
    }
    onPreview({
      kind: "text",
      url: mediaUrl || "#",
      label: it.name,
      filename: it.name,
      textContent:
        it.textContent ||
        (it.path
          ? `Path: ${it.path}\nSize: ${it.sizeLabel}\nType: ${it.kind}`
          : `${it.name}\nType: ${it.kind}\nSize: ${it.sizeLabel}\nSource: ${it.source}`),
    });
  };

  const handleToggleFav = async (id: string) => {
    await toggleLibraryFavorite(id);
    onRefresh();
  };

  const handleDelete = async (id: string) => {
    await deleteLibraryItem(id);
    onRefresh();
  };

  const filterTabs: Array<{ id: FilterTab; label: string }> = [
    { id: "all", label: "All" },
    { id: "favorites", label: "Favorites" },
    { id: "image", label: "Images" },
    { id: "doc", label: "Docs" },
    { id: "sheet", label: "Sheets" },
    { id: "pdf", label: "PDFs" },
    { id: "video", label: "Videos" },
    { id: "audio", label: "Audio" },
    { id: "code", label: "Code" },
  ];

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-canvas">
      {/* Header */}
      <div className="border-b border-line px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-ink-strong">Library</h1>
            <p className="text-xs text-ink-muted">
              Every file created or attached across your chats — duplicate-safe &amp; local.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search library…"
                className="h-8 w-44 rounded-lg border border-line bg-card pl-8 pr-7 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none sm:w-56"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-ink-strong"
                  aria-label="Clear search"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
            <div className="flex items-center rounded-lg border border-line bg-card p-0.5">
              <button
                type="button"
                onClick={() => setLayout("grid")}
                className={`rounded-md p-1.5 transition ${
                  layout === "grid" ? "bg-hover text-ink-strong" : "text-ink-subtle hover:text-ink-strong"
                }`}
                title="Grid view"
                aria-label="Grid view"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLayout("list")}
                className={`rounded-md p-1.5 transition ${
                  layout === "list" ? "bg-hover text-ink-strong" : "text-ink-subtle hover:text-ink-strong"
                }`}
                title="List view"
                aria-label="List view"
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleUploadFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-medium text-accent-fg transition hover:opacity-90"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload</span>
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="mx-auto mt-3 flex max-w-6xl items-center gap-1.5 overflow-x-auto pb-0.5">
          {filterTabs.map((t) => {
            const count = counts[t.id];
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                  active
                    ? "bg-ink-strong text-canvas"
                    : "border border-line bg-card text-ink-muted hover:text-ink-strong"
                }`}
              >
                <span>{t.label}</span>
                {count > 0 && (
                  <span
                    className={`text-[10px] tabular-nums ${
                      active ? "opacity-80" : "text-ink-subtle"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Content */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-6xl">
          {toast && (
            <div className="mb-4 rounded-xl border border-accent/30 bg-accent-soft px-3.5 py-2 text-xs font-medium text-ink-strong">
              {toast}
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-card/40 px-6 py-16 text-center">
              <ImageIcon className="mb-3 h-8 w-8 text-ink-subtle" />
              <p className="text-sm font-medium text-ink-strong">
                {items.length === 0 ? "Your Library is empty" : "No matching files"}
              </p>
              <p className="mt-1 max-w-sm text-xs text-ink-muted">
                {items.length === 0
                  ? "Attach or generate images, PDFs, sheets, docs, videos, audio, or code in any chat — they'll appear here automatically without duplicates."
                  : "Try a different filter or search query."}
              </p>
            </div>
          ) : layout === "grid" ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {filtered.map((it) => {
                const meta = KIND_META[it.kind] ?? KIND_META.file;
                const Icon = meta.icon;
                const imgSrc = it.kind === "image" ? it.dataUrl || it.url : undefined;
                const showImg = !!imgSrc && !brokenImages[it.id];
                const sourceConvId = it.conversationIds[0];

                return (
                  <div
                    key={it.id}
                    className="group relative flex flex-col overflow-hidden rounded-xl border border-line bg-card transition hover:border-accent/60"
                  >
                    <button
                      type="button"
                      onClick={() => openItemPreview(it)}
                      className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-canvas/70"
                    >
                      {showImg ? (
                        <img
                          src={imgSrc}
                          alt={it.name}
                          onError={() => setBrokenImages((p) => ({ ...p, [it.id]: true }))}
                          className="h-full w-full object-cover transition group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${meta.bg}`}>
                          <Icon className={`h-6 w-6 ${meta.color}`} />
                        </div>
                      )}
                      <span className="absolute left-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-white backdrop-blur-sm">
                        {meta.label}
                      </span>
                    </button>

                    {/* Favorite button */}
                    <button
                      type="button"
                      onClick={() => void handleToggleFav(it.id)}
                      className={`absolute right-2 top-2 rounded-md p-1 transition ${
                        it.favorite
                          ? "bg-amber-400/90 text-black"
                          : "bg-black/50 text-white opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                      }`}
                      title={it.favorite ? "Remove favorite" : "Add to favorites"}
                      aria-label={it.favorite ? "Remove favorite" : "Add to favorites"}
                    >
                      <Star className={`h-3 w-3 ${it.favorite ? "fill-current" : ""}`} />
                    </button>

                    <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                      <button
                        type="button"
                        onClick={() => openItemPreview(it)}
                        className="text-left"
                      >
                        <div className="truncate text-xs font-medium text-ink-strong" title={it.name}>
                          {it.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-ink-subtle">
                          <span className="capitalize">{it.source}</span>
                          {it.sizeLabel && <span>· {it.sizeLabel}</span>}
                        </div>
                      </button>

                      <div className="flex items-center justify-between border-t border-line/60 pt-1.5">
                        <span className="text-[10px] text-ink-subtle">
                          {formatShortDate(it.lastSeenAt)}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => onAttachToChat(it)}
                            className="rounded p-1 text-ink-subtle transition hover:bg-hover hover:text-ink-strong"
                            title="Attach to chat"
                            aria-label={`Attach ${it.name} to chat`}
                          >
                            <Paperclip className="h-3 w-3" />
                          </button>
                          {sourceConvId && (
                            <button
                              type="button"
                              onClick={() => onOpenConversation(sourceConvId)}
                              className="rounded p-1 text-ink-subtle transition hover:bg-hover hover:text-ink-strong"
                              title="Open source chat"
                              aria-label="Open source chat"
                            >
                              <MessageSquare className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDelete(it.id)}
                            className="rounded p-1 text-ink-subtle transition hover:bg-hover hover:text-red-500"
                            title="Remove from Library"
                            aria-label={`Remove ${it.name} from Library`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-line bg-card">
              <div className="divide-y divide-line">
                {filtered.map((it) => {
                  const meta = KIND_META[it.kind] ?? KIND_META.file;
                  const Icon = meta.icon;
                  const sourceConvId = it.conversationIds[0];
                  return (
                    <div
                      key={it.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 transition hover:bg-hover/50"
                    >
                      <button
                        type="button"
                        onClick={() => openItemPreview(it)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${meta.bg}`}>
                          <Icon className={`h-4 w-4 ${meta.color}`} />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-ink-strong">{it.name}</div>
                          <div className="mt-0.5 text-[10px] text-ink-subtle">
                            {meta.label} · <span className="capitalize">{it.source}</span>
                            {it.sizeLabel ? ` · ${it.sizeLabel}` : ""}
                            {it.lastSeenAt ? ` · ${formatShortDate(it.lastSeenAt)}` : ""}
                          </div>
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleToggleFav(it.id)}
                          className={`rounded-md p-1.5 transition hover:bg-hover ${
                            it.favorite ? "text-amber-500" : "text-ink-subtle"
                          }`}
                          title="Favorite"
                        >
                          <Star className={`h-3.5 w-3.5 ${it.favorite ? "fill-current" : ""}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAttachToChat(it)}
                          className="rounded-md p-1.5 text-ink-subtle transition hover:bg-hover hover:text-ink-strong"
                          title="Attach to chat"
                        >
                          <Paperclip className="h-3.5 w-3.5" />
                        </button>
                        {sourceConvId && (
                          <button
                            type="button"
                            onClick={() => onOpenConversation(sourceConvId)}
                            className="rounded-md p-1.5 text-ink-subtle transition hover:bg-hover hover:text-ink-strong"
                            title="Open source chat"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDelete(it.id)}
                          className="rounded-md p-1.5 text-ink-subtle transition hover:bg-hover hover:text-red-500"
                          title="Remove from Library"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
