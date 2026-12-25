import React, { useState } from "react";
import { ChevronDown, ChevronRight, Sparkles, Terminal, CheckCircle2, AlertCircle } from "lucide-react";
import type { Message } from "../types";

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded bg-surface-hover px-1.5 py-0.5 font-mono text-[12px] text-accent"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-2 text-[14px] leading-relaxed text-ink/95">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;
        if (line.startsWith("- ")) {
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-subtle" />
              <span>{renderInline(line.slice(2))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

export const MessageRow: React.FC<{ message: Message }> = ({ message }) => {
  const [thoughtOpen, setThoughtOpen] = useState(false);

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-2xl border border-surface-border bg-surface-elevated px-4 py-2.5 text-[14px] leading-relaxed text-ink">
          {message.content}
        </div>
      </div>
    );
  }

  if (message.role === "tool" && message.tool_result) {
    const res = message.tool_result;
    return (
      <div className="rounded-xl border border-surface-border bg-surface-elevated/70 px-3 py-2 text-xs">
        <div className="flex items-center gap-2 text-ink-muted">
          {res.is_error ? (
            <AlertCircle className="h-3.5 w-3.5 text-red-400" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
          )}
          <Terminal className="h-3 w-3" />
          <span className="font-mono">{res.name}</span>
        </div>
        {res.output && (
          <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-surface p-2 font-mono text-[11px] text-ink-muted">
            {res.output}
          </pre>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {message.thought && (
        <div className="inline-block max-w-full">
          <button
            onClick={() => setThoughtOpen((prev) => !prev)}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-ink-subtle transition hover:bg-surface-hover hover:text-ink-muted"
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
            <div className="mt-1 rounded-xl border border-surface-border bg-surface-elevated/60 px-3 py-2 text-xs leading-relaxed text-ink-muted">
              {message.thought}
            </div>
          )}
        </div>
      )}

      {message.content && <SimpleMarkdown content={message.content} />}
    </div>
  );
};
