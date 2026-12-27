import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  Folder,
  FolderSearch,
  GitBranch,
  Globe,
  KeyRound,
  Music,
  Search,
  Terminal,
  ThumbsDown,
  ThumbsUp,
  Users,
} from "lucide-react";
import type { Message, ToolResult } from "../types";
import { relativeTime } from "../bridge";
import { formatToolTarget } from "../agent/tools";
import { MediaPreviewModal, triggerMediaDownload, type PreviewMediaItem } from "./MediaPreviewModal";

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(
    /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`|\[[^\]]+\]\((?:https?:\/\/[^\s)]+)\)|\*[^*\s][^*]*\*|https?:\/\/[^\s)]+)/g
  );
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-ink-strong">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("~~") && part.endsWith("~~")) {
      return (
        <del key={i} className="text-ink-muted line-through">
          {part.slice(2, -2)}
        </del>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded-md border border-line/60 bg-sidebar/80 px-1.5 py-0.5 font-mono text-[12px] text-ink-strong"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const mdLink = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (mdLink) {
      return (
        <a
          key={i}
          href={mdLink[2]}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-accent underline decoration-accent/40 underline-offset-2 transition hover:decoration-accent"
        >
          {mdLink[1]}
        </a>
      );
    }
    if (/^https?:\/\/[^\s)]+$/.test(part)) {
      return (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noreferrer"
          className="break-all font-medium text-accent underline decoration-accent/40 underline-offset-2 transition hover:decoration-accent"
        >
          {part}
        </a>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={i} className="italic text-ink-strong">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-line bg-sidebar/55 shadow-sm">
      <div className="flex items-center justify-between border-b border-line/80 bg-sidebar/80 px-3.5 py-1.5 text-[11px] font-medium text-ink-muted">
        <span className="font-mono lowercase">{language || "code"}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-ink transition hover:bg-hover hover:text-ink-strong"
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-accent" />
              <span className="text-accent">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[12.5px] leading-relaxed text-ink-strong">
        <code>{code}</code>
      </pre>
    </div>
  );
}

type Segment =
  | { kind: "text"; text: string }
  | { kind: "code"; language: string; code: string };

function parseSegments(content: string): Segment[] {
  const segments: Segment[] = [];
  const fenceRe = /```([a-zA-Z0-9_+\-#.]*)\n?([\s\S]*?)(?:```|$)/g;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRe.exec(content)) !== null) {
    if (match.index > last) {
      const text = content.slice(last, match.index).trim();
      if (text) segments.push({ kind: "text", text });
    }
    const lang = match[1]?.trim() || "code";
    const code = match[2].replace(/\n$/, "");
    segments.push({ kind: "code", language: lang, code });
    last = match.index + match[0].length;
    if (!match[0].endsWith("```")) break;
  }

  if (last < content.length) {
    const tail = content.slice(last).trim();
    if (tail) {
      // Auto-box unfenced code replies from small models (e.g. raw `def ...`, `if (...) { ... }`)
      const hasCodeStart =
        /^(?:def |class |import |from |function |const |let |var |public class |#include |<!doctype html>|<html|if\s*\(|for\s*\(|while\s*\(|console\.log\(|print\(|return\b)/i.test(
          tail
        );
      const hasCodeLines =
        (tail.includes("{") && tail.includes("}")) ||
        (tail.match(/;\s*$/gm)?.length ?? 0) >= 2 ||
        /console\.log\(|\bdef\s+\w+\(/.test(tail);
      const looksLikeRawCode = segments.length === 0 && tail.includes("\n") && (hasCodeStart || hasCodeLines);
      if (looksLikeRawCode) {
        const lang = /^(?:def |class |import |from |print\()/m.test(tail)
          ? "python"
          : /console\.log\(|\b(?:const|let|var|function)\b/.test(tail)
            ? "javascript"
            : /^(?:<!doctype html>|<html)/i.test(tail)
              ? "html"
              : /^#include/m.test(tail)
                ? "c"
                : /^public class/m.test(tail)
                  ? "java"
                  : "code";
        segments.push({ kind: "code", language: lang, code: tail });
      } else {
        segments.push({ kind: "text", text: tail });
      }
    }
  }

  return segments;
}

function MermaidBlock({ code }: { code: string }) {
  const [svg, setSvg] = useState<string>("");
  const [err, setErr] = useState<string>("");
  const [showSource, setShowSource] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({ startOnLoad: false, theme: "neutral", securityLevel: "strict" });
        const id = `mmd_${Math.random().toString(36).slice(2, 9)}`;
        const { svg: rendered } = await mermaid.render(id, code.trim());
        if (!cancelled) {
          setSvg(rendered);
          setErr("");
        }
      } catch (e) {
        if (!cancelled) {
          setErr(e instanceof Error ? e.message : "Could not render diagram");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-line bg-card/85 shadow-sm">
      <div className="flex items-center justify-between border-b border-line/70 px-3 py-1.5 text-[11px] text-ink-muted">
        <span className="font-medium">Diagram (Mermaid)</span>
        <button
          type="button"
          onClick={() => setShowSource((v) => !v)}
          className="rounded px-2 py-0.5 text-[10px] hover:bg-hover hover:text-ink-strong"
        >
          {showSource ? "Diagram" : "Source"}
        </button>
      </div>
      {showSource || err ? (
        <div className="p-3">
          {err && <div className="mb-2 text-[10px] text-amber-500">Diagram syntax note: {err}</div>}
          <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-ink-strong">
            {code}
          </pre>
        </div>
      ) : svg ? (
        <div
          className="flex justify-center overflow-x-auto bg-white p-4"
          // Rendered by mermaid with securityLevel: "strict"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="p-4 text-center text-[11px] text-ink-muted">Rendering diagram…</div>
      )}
    </div>
  );
}

function SimpleMarkdown({ content }: { content: string }) {
  const segments = parseSegments(content);
  return (
    <div className="space-y-2.5 text-[14px] leading-relaxed text-ink-strong">
      {segments.map((seg, sIdx) => {
        if (seg.kind === "code") {
          if (seg.language.toLowerCase() === "mermaid") {
            return <MermaidBlock key={sIdx} code={seg.code} />;
          }
          return <CodeBlock key={sIdx} language={seg.language} code={seg.code} />;
        }
        const lines = seg.text.split("\n");
        const nodes: React.ReactNode[] = [];
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const trimmed = line.trim();
          if (!trimmed) {
            nodes.push(<div key={i} className="h-1" />);
            continue;
          }
          if (/^---+$/.test(trimmed)) {
            nodes.push(<hr key={i} className="my-2 border-line/80" />);
            continue;
          }
          const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
          if (headingMatch) {
            const level = headingMatch[1].length;
            const cls =
              level === 1
                ? "mt-2 text-lg font-bold text-ink-strong"
                : level === 2
                  ? "mt-2 text-base font-bold text-ink-strong"
                  : "mt-1.5 text-sm font-semibold text-ink-strong";
            nodes.push(
              <div key={i} className={cls}>
                {renderInline(headingMatch[2])}
              </div>
            );
            continue;
          }
          // Markdown table block
          if (trimmed.startsWith("|") && i + 1 < lines.length && /^\|[\s\-:|]+\|$/.test(lines[i + 1].trim())) {
            const headerCells = trimmed.split("|").slice(1, -1).map((c) => c.trim());
            const bodyRows: string[][] = [];
            let j = i + 2;
            while (j < lines.length && lines[j].trim().startsWith("|")) {
              bodyRows.push(lines[j].trim().split("|").slice(1, -1).map((c) => c.trim()));
              j++;
            }
            nodes.push(
              <div key={i} className="my-2 overflow-x-auto rounded-xl border border-line bg-card/70">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-sidebar/60">
                      {headerCells.map((h, hi) => (
                        <th key={hi} className="px-3 py-2 font-semibold text-ink-strong">
                          {renderInline(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {bodyRows.map((row, ri) => (
                      <tr key={ri} className="border-b border-line/60 last:border-0">
                        {row.map((cell, ci) => (
                          <td key={ci} className="px-3 py-2 text-ink">
                            {renderInline(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
            i = j - 1;
            continue;
          }
          if (trimmed.startsWith("> ")) {
            nodes.push(
              <blockquote
                key={i}
                className="my-1 rounded-r-lg border-l-2 border-accent/70 bg-sidebar/45 py-1.5 pl-3 pr-2.5 text-[13px] italic text-ink-muted"
              >
                {renderInline(trimmed.slice(2))}
              </blockquote>
            );
            continue;
          }
          const orderedMatch = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
          if (orderedMatch) {
            const indent = Math.min(3, Math.floor(orderedMatch[1].length / 2));
            nodes.push(
              <div
                key={i}
                style={{ paddingLeft: `${indent * 16 + 4}px` }}
                className="flex items-start gap-2"
              >
                <span className="mt-0.5 shrink-0 font-mono text-[12px] font-semibold text-accent">
                  {orderedMatch[2]}.
                </span>
                <span className="min-w-0">{renderInline(orderedMatch[3])}</span>
              </div>
            );
            continue;
          }
          const bulletMatch = line.match(/^(\s*)[-*•]\s+(.*)$/);
          if (bulletMatch) {
            const indent = Math.min(3, Math.floor(bulletMatch[1].length / 2));
            nodes.push(
              <div
                key={i}
                style={{ paddingLeft: `${indent * 16 + 4}px` }}
                className="flex items-start gap-2"
              >
                <span
                  className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${
                    indent === 0 ? "bg-accent/75" : "border border-ink-subtle bg-transparent"
                  }`}
                />
                <span className="min-w-0">{renderInline(bulletMatch[2])}</span>
              </div>
            );
            continue;
          }
          nodes.push(<p key={i}>{renderInline(line)}</p>);
        }
        return (
          <div key={sIdx} className="space-y-1.5">
            {nodes}
          </div>
        );
      })}
    </div>
  );
}

function toolIcon(name: string) {
  if (name === "run_command") return <Terminal className="h-3.5 w-3.5 shrink-0" />;
  if (name === "grep" || name === "glob") return <Search className="h-3.5 w-3.5 shrink-0" />;
  if (name === "list_dir") return <FolderSearch className="h-3.5 w-3.5 shrink-0" />;
  if (name === "git_status" || name === "git_diff") return <GitBranch className="h-3.5 w-3.5 shrink-0" />;
  if (name === "web_search" || name === "fetch_url") return <Globe className="h-3.5 w-3.5 shrink-0" />;
  if (name === "spawn_subagent") return <Users className="h-3.5 w-3.5 shrink-0" />;
  return <FileCode2 className="h-3.5 w-3.5 shrink-0" />;
}

function DiffView({ diff }: { diff: string }) {
  const lines = diff.split("\n");
  return (
    <pre className="mt-1.5 max-h-60 overflow-auto rounded-lg border border-line/70 bg-canvas p-2 font-mono text-[11px] leading-relaxed">
      {lines.map((line, i) => {
        const isAdd = line.startsWith("+") && !line.startsWith("+++");
        const isDel = line.startsWith("-") && !line.startsWith("---");
        const isHdr = line.startsWith("@@") || line.startsWith("---") || line.startsWith("+++");
        const cls = isAdd
          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : isDel
            ? "bg-red-500/10 text-red-700 dark:text-red-300"
            : isHdr
              ? "text-ink-subtle font-semibold"
              : "text-ink";
        return (
          <div key={i} className={`whitespace-pre px-1 ${cls}`}>
            {line || " "}
          </div>
        );
      })}
    </pre>
  );
}

function ToolStepCard({ step, defaultOpen = false }: { step: ToolResult; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(
    defaultOpen || step.is_error || Boolean(step.diff) || Boolean(step.screenshot) || step.name === "update_plan"
  );
  const target = formatToolTarget(step.name, step.args);
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card/75 text-xs">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center gap-2 px-3 py-1.5 text-left transition hover:bg-hover/60"
      >
        {open ? (
          <ChevronDown className="h-3 w-3 shrink-0 text-ink-subtle" />
        ) : (
          <ChevronRight className="h-3 w-3 shrink-0 text-ink-subtle" />
        )}
        {step.is_error ? (
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600" />
        ) : (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-accent" />
        )}
        <span className="text-ink-muted">{toolIcon(step.name)}</span>
        <span className="font-mono font-semibold text-ink-strong">{step.name}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-muted">{target}</span>
        {step.summary && (
          <span className="shrink-0 rounded-md bg-sidebar/80 px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
            {step.summary}
          </span>
        )}
        {typeof step.duration_ms === "number" && (
          <span className="shrink-0 text-[10px] tabular-nums text-ink-subtle">{step.duration_ms}ms</span>
        )}
      </button>
      {open && (
        <div className="border-t border-line/70 px-3 py-2">
          {step.screenshot ? (
            <div className="space-y-1.5">
              <div className="text-[11px] text-ink-muted">{step.output}</div>
              <img
                src={step.screenshot}
                alt="Browser screenshot"
                className="max-h-80 w-auto rounded-lg border border-line object-contain shadow-sm"
              />
            </div>
          ) : step.diff ? (
            <DiffView diff={step.diff} />
          ) : (
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-canvas p-2 font-mono text-[11px] leading-relaxed text-ink">
              {step.output || "(no output)"}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

function extractMediaFromText(content: string): Array<{ kind: "image" | "video"; url: string; label?: string }> {
  const found: Array<{ kind: "image" | "video"; url: string; label?: string }> = [];
  const seen = new Set<string>();
  const add = (kind: "image" | "video", url: string, label?: string) => {
    const clean = url.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    found.push({ kind, url: clean, label });
  };

  // Markdown images: ![alt](url)
  const mdRe = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+|data:image\/[^\s)]+)\)/gi;
  let m: RegExpExecArray | null;
  while ((m = mdRe.exec(content)) !== null) {
    add("image", m[2], m[1] || undefined);
  }

  // Direct video URLs
  const vidRe = /(https?:\/\/[^\s"'<>]+\.(?:mp4|webm|mov)(?:\?[^\s"'<>]*)?)/gi;
  while ((m = vidRe.exec(content)) !== null) {
    add("video", m[1]);
  }

  // Direct image URLs
  const imgRe = /(https?:\/\/[^\s"'<>]+\.(?:png|jpe?g|webp|gif)(?:\?[^\s"'<>]*)?)/gi;
  while ((m = imgRe.exec(content)) !== null) {
    add("image", m[1]);
  }
  return found;
}

function downloadMedia(url: string, filename: string) {
  triggerMediaDownload(url, filename);
}

export const MessageRow: React.FC<{
  message: Message;
  showStepsVerbose?: boolean;
  onOpenVault?: () => void;
  onContinue?: () => void;
}> = ({
  message,
  showStepsVerbose = false,
  onOpenVault,
  onContinue,
}) => {
  const [thoughtOpen, setThoughtOpen] = useState(showStepsVerbose);
  const [copied, setCopied] = useState(false);
  const [previewItem, setPreviewItem] = useState<PreviewMediaItem | null>(null);

  if (message.role === "user") {
    return (
      <div className="flex flex-col items-end gap-1.5">
        {message.files && message.files.length > 0 && (
          <div className="flex max-w-[92%] flex-wrap justify-end gap-2">
            {message.files.map((f) => {
              const iconEl =
                f.kind === "sheet" ? <FileSpreadsheet className="h-4 w-4 text-emerald-500" /> :
                f.kind === "pdf" ? <FileText className="h-4 w-4 text-red-500" /> :
                f.kind === "doc" ? <FileText className="h-4 w-4 text-blue-500" /> :
                f.kind === "video" ? <Film className="h-4 w-4 text-purple-500" /> :
                f.kind === "audio" ? <Music className="h-4 w-4 text-amber-500" /> :
                f.kind === "code" ? <FileCode2 className="h-4 w-4 text-sky-500" /> :
                f.kind === "folder" ? <Folder className="h-4 w-4 text-accent" /> :
                <FileText className="h-4 w-4 text-ink-muted" />;
              const canPreview =
                (f.kind === "video" && Boolean(f.dataUrl)) ||
                (f.kind === "audio" && Boolean(f.dataUrl)) ||
                (f.kind === "pdf" && Boolean(f.dataUrl)) ||
                Boolean(f.textContent);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    if (f.kind === "video" && f.dataUrl) {
                      setPreviewItem({ kind: "video", url: f.dataUrl, label: f.name, filename: f.name });
                    } else if (f.kind === "audio" && f.dataUrl) {
                      setPreviewItem({ kind: "audio", url: f.dataUrl, label: f.name, filename: f.name });
                    } else if (f.kind === "pdf" && f.dataUrl) {
                      setPreviewItem({ kind: "pdf", url: f.dataUrl, label: f.name, filename: f.name });
                    } else if (f.textContent) {
                      setPreviewItem({ kind: "text", url: f.dataUrl || "", label: f.name, filename: f.name, textContent: f.textContent });
                    }
                  }}
                  className={`flex h-[50px] w-[200px] items-center gap-2.5 rounded-xl border border-line bg-card/95 px-3 text-left text-xs shadow-sm transition ${
                    canPreview ? "cursor-pointer hover:border-accent" : "cursor-default"
                  }`}
                  title={canPreview ? `Click to preview ${f.name}` : f.path || f.name}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-canvas">{iconEl}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink-strong">{f.name}</span>
                    <span className="block truncate text-[10px] text-ink-subtle">
                      {f.kind === "folder" ? (f.path || "Folder") : f.sizeLabel}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {message.images && message.images.length > 0 && (
          <div className="flex max-w-[92%] flex-wrap justify-end gap-2">
            {message.images.map((src, i) => (
              <button
                key={i}
                type="button"
                onClick={() =>
                  setPreviewItem({
                    kind: "image",
                    url: src,
                    label: `Attached image ${i + 1}`,
                    filename: `attachment-${i + 1}.png`,
                  })
                }
                className="overflow-hidden rounded-xl border border-line bg-card shadow-sm transition hover:border-accent"
                title="Click to preview"
              >
                <img
                  src={src}
                  alt={`Attached screenshot ${i + 1}`}
                  className="h-32 w-auto max-w-[260px] object-cover"
                />
              </button>
            ))}
          </div>
        )}
        {message.content && (
          <div className="max-w-[78%] rounded-2xl border border-line bg-card/95 px-4 py-2.5 text-[14px] leading-relaxed text-ink-strong shadow-sm">
            {message.content}
          </div>
        )}
        <MediaPreviewModal item={previewItem} onClose={() => setPreviewItem(null)} />
      </div>
    );
  }

  if (message.role === "tool" && message.tool_result) {
    return <ToolStepCard step={message.tool_result} defaultOpen={showStepsVerbose} />;
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-2">
      {(message.thought || (message.tool_steps && message.tool_steps.length > 0)) && (() => {
        const steps = message.tool_steps ?? [];
        const totalMs = steps.reduce((acc, s) => acc + (s.duration_ms || 0), 0);
        const errCount = steps.filter((s) => s.is_error).length;
        const label =
          steps.length > 0
            ? `Thought · ${steps.length} ${steps.length === 1 ? "tool" : "tools"}${
                totalMs > 0 ? ` · ${(totalMs / 1000).toFixed(1)}s` : ""
              }${errCount > 0 ? ` · ${errCount} err` : ""}`
            : "Thought";
        return (
          <div className="block max-w-full">
            <button
              type="button"
              onClick={() => setThoughtOpen((prev) => !prev)}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-ink-muted transition hover:bg-hover hover:text-ink-strong"
            >
              {thoughtOpen ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <span>{label}</span>
            </button>
            {thoughtOpen && (
              <div className="mt-1.5 space-y-2">
                {message.thought && (
                  <div className="whitespace-pre-wrap rounded-xl border border-line bg-card/70 px-3 py-2 text-xs leading-relaxed text-ink-muted">
                    {message.thought}
                  </div>
                )}
                {steps.length > 0 && (
                  <div className="space-y-1.5">
                    {steps.map((step) => (
                      <ToolStepCard
                        key={step.tool_call_id}
                        step={step}
                        defaultOpen={showStepsVerbose}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {message.content && (() => {
        const hasVaultAction = message.content.includes("[[OPEN_VAULT]]");
        const hasContinueAction = message.content.includes("[[CONTINUE_TURN]]");
        const cleanContent = message.content
          .replace(/\[\[OPEN_VAULT\]\]/g, "")
          .replace(/\[\[CONTINUE_TURN\]\]/g, "")
          .trim();
        return (
          <>
            {cleanContent && (
              <div className="min-w-0 overflow-hidden break-words [overflow-wrap:anywhere]">
                <SimpleMarkdown content={cleanContent} />
              </div>
            )}
            {(hasVaultAction || hasContinueAction) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {hasVaultAction && onOpenVault && (
                  <button
                    type="button"
                    onClick={onOpenVault}
                    className="inline-flex items-center gap-2 rounded-xl border border-accent/40 bg-accent-soft px-3.5 py-2 text-xs font-semibold text-accent shadow-sm transition hover:bg-accent hover:text-accent-fg"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Add Credential</span>
                  </button>
                )}
                {hasContinueAction && onContinue && (
                  <button
                    type="button"
                    onClick={onContinue}
                    className="inline-flex items-center gap-2 rounded-xl border border-accent/40 bg-accent-soft px-3.5 py-2 text-xs font-semibold text-accent shadow-sm transition hover:bg-accent hover:text-accent-fg"
                  >
                    <span>Continue (+100 steps)</span>
                  </button>
                )}
              </div>
            )}
          </>
        );
      })()}

      {(() => {
        const explicit = message.media ?? [];
        const inline = extractMediaFromText(message.content || "").filter(
          (item) => !explicit.some((e) => e.url === item.url)
        );
        const allMedia = [
          ...explicit.map((e) => ({ kind: e.kind, url: e.url, label: e.prompt, filename: e.filename })),
          ...inline.map((e) => ({ kind: e.kind, url: e.url, label: e.label, filename: undefined })),
        ];
        if (allMedia.length === 0) return null;
        return (
          <div className="flex flex-wrap gap-3 pt-1">
            {allMedia.map((item, idx) => {
              const defaultName =
                item.filename ||
                `electron-${item.kind}-${idx + 1}.${
                  item.kind === "video" ? "mp4" : item.kind === "audio" ? "mp3" : "png"
                }`;
              return (
                <div
                  key={`${item.url}-${idx}`}
                  className="max-w-md w-full overflow-hidden rounded-2xl border border-line bg-card/80 shadow-sm sm:w-auto"
                >
                  {item.kind === "video" ? (
                    <button
                      type="button"
                      onClick={() => setPreviewItem({ ...item, filename: defaultName })}
                      className="block w-full bg-black text-left"
                      title="Click to preview video"
                    >
                      <video
                        src={item.url}
                        controls
                        playsInline
                        className="max-h-72 w-full bg-black object-contain"
                      />
                    </button>
                  ) : item.kind === "audio" ? (
                    <div className="p-3">
                      <audio src={item.url} controls className="w-64 max-w-full" />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPreviewItem({ ...item, filename: defaultName })}
                      className="block w-full bg-canvas"
                      title="Click to preview full size"
                    >
                      <img
                        src={item.url}
                        alt={item.label || `Generated image ${idx + 1}`}
                        className="max-h-80 w-full bg-canvas object-contain transition hover:opacity-95"
                      />
                    </button>
                  )}
                  <div className="flex items-center justify-between gap-2 border-t border-line/70 px-3 py-1.5 text-[11px]">
                    <span className="min-w-0 truncate text-ink-muted">
                      {item.label || (item.kind === "video" ? "Video" : item.kind === "audio" ? "Audio" : "Image")}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-ink-muted hover:bg-hover hover:text-ink-strong"
                        title="Open full size"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => downloadMedia(item.url, defaultName)}
                        className="inline-flex items-center gap-1 rounded-md border border-line bg-canvas px-2 py-0.5 font-medium text-ink-strong hover:border-accent hover:text-accent"
                        title="Download"
                      >
                        <Download className="h-3 w-3" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        );
      })()}

      <div className="flex items-center gap-2 pt-0.5 text-ink-subtle">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="rounded p-1 transition hover:bg-hover hover:text-ink-strong"
          title="Copy"
          aria-label="Copy message"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-accent" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          className="rounded p-1 transition hover:bg-hover hover:text-ink-strong"
          aria-label="Good response"
        >
          <ThumbsUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          className="rounded p-1 transition hover:bg-hover hover:text-ink-strong"
          aria-label="Poor response"
        >
          <ThumbsDown className="h-3.5 w-3.5" />
        </button>
        <span className="ml-1 text-[11px]">{relativeTime(message.created_at)}</span>
      </div>
      <MediaPreviewModal item={previewItem} onClose={() => setPreviewItem(null)} />
    </div>
  );
};
