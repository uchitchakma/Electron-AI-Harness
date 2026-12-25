import React, { useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Sparkles,
  Terminal,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { Message } from "../types";
import { relativeTime } from "../bridge";

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-ink-strong">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded-md bg-sidebar/80 px-1.5 py-0.5 font-mono text-[12px] text-ink-strong"
        >
          {part.slice(1, -1)}
        </code>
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

function SimpleMarkdown({ content }: { content: string }) {
  const segments = parseSegments(content);
  return (
    <div className="space-y-2.5 text-[14px] leading-relaxed text-ink-strong">
      {segments.map((seg, sIdx) => {
        if (seg.kind === "code") {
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
          if (line.startsWith("- ") || line.startsWith("* ")) {
            nodes.push(
              <div key={i} className="flex gap-2 pl-1">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-subtle" />
                <span>{renderInline(line.slice(2))}</span>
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

export const MessageRow: React.FC<{ message: Message; showStepsVerbose?: boolean }> = ({
  message,
  showStepsVerbose = false,
}) => {
  const [thoughtOpen, setThoughtOpen] = useState(showStepsVerbose);
  const [copied, setCopied] = useState(false);

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[78%] rounded-2xl border border-line bg-card/95 px-4 py-2.5 text-[14px] leading-relaxed text-ink-strong shadow-sm">
          {message.content}
        </div>
      </div>
    );
  }

  if (message.role === "tool" && message.tool_result) {
    const res = message.tool_result;
    return (
      <div className="rounded-xl border border-line bg-card/80 px-3.5 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-ink-muted">
          {res.is_error ? (
            <AlertCircle className="h-3.5 w-3.5 text-red-600" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 text-accent" />
          )}
          <Terminal className="h-3 w-3" />
          <span className="font-mono text-ink-strong">{res.name}</span>
        </div>
        {res.output && (
          <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-canvas p-2 font-mono text-[11px] text-ink">
            {res.output}
          </pre>
        )}
      </div>
    );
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
      {message.thought && (
        <div className="inline-block max-w-full">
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
            <Sparkles className="h-3 w-3" />
            <span>Thought</span>
          </button>
          {thoughtOpen && (
            <div className="mt-1 rounded-xl border border-line bg-card/70 px-3 py-2 text-xs leading-relaxed text-ink-muted">
              {message.thought}
            </div>
          )}
        </div>
      )}

      {message.content && <SimpleMarkdown content={message.content} />}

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
    </div>
  );
};
