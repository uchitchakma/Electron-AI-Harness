import React, { useEffect } from "react";
import { Download, ExternalLink, X } from "lucide-react";

export interface PreviewMediaItem {
  kind: "image" | "video" | "audio" | "pdf" | "text";
  url: string;
  label?: string;
  filename?: string;
  textContent?: string;
}

export function triggerMediaDownload(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noreferrer";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const MediaPreviewModal: React.FC<{
  item: PreviewMediaItem | null;
  onClose: () => void;
}> = ({ item, onClose }) => {
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  if (!item) return null;

  const fallbackName =
    item.filename ||
    `electron-${item.kind}.${item.kind === "video" ? "mp4" : item.kind === "audio" ? "mp3" : "png"}`;

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col bg-black/80 p-4 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div
        className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 rounded-2xl border border-white/15 bg-black/60 px-4 py-2.5 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 truncate text-xs font-medium">
          {item.label || fallbackName}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-2.5 py-1 text-[11px] font-medium text-white/90 transition hover:bg-white/10"
            title="Open in new tab"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Open</span>
          </a>
          <button
            type="button"
            onClick={() => triggerMediaDownload(item.url, fallbackName)}
            className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-fg transition hover:opacity-90"
            title="Download"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-white/80 transition hover:bg-white/15 hover:text-white"
            aria-label="Close preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Centered Content */}
      <div
        className="mx-auto flex min-h-0 flex-1 items-center justify-center py-4"
        onClick={(e) => e.stopPropagation()}
      >
        {item.kind === "video" ? (
          <video
            src={item.url}
            controls
            autoPlay
            playsInline
            className="max-h-full max-w-full rounded-xl bg-black shadow-2xl"
          />
        ) : item.kind === "audio" ? (
          <div className="rounded-2xl border border-white/15 bg-black/70 p-6 shadow-2xl">
            <audio src={item.url} controls autoPlay className="w-80 max-w-[80vw]" />
          </div>
        ) : item.kind === "pdf" ? (
          <iframe
            src={item.url}
            title={item.label || item.filename || "PDF preview"}
            className="h-[78vh] w-[min(88vw,920px)] rounded-xl border border-white/15 bg-white shadow-2xl"
          />
        ) : item.kind === "text" ? (
          <pre className="max-h-[78vh] w-[min(88vw,920px)] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-white/15 bg-[#121212] p-5 font-mono text-xs leading-relaxed text-neutral-100 shadow-2xl">
            {item.textContent || ""}
          </pre>
        ) : (
          <img
            src={item.url}
            alt={item.label || "Preview"}
            className="max-h-full max-w-full rounded-xl object-contain shadow-2xl"
          />
        )}
      </div>
    </div>
  );
};
