import type { ToolResult } from "../types";

export interface OpenAiToolSpec {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

/**
 * OpenCode-style built-in tool catalog shared across all model providers.
 */
export const BUILTIN_TOOL_SPECS: OpenAiToolSpec[] = [
  {
    type: "function",
    function: {
      name: "list_dir",
      description: "List files and folders at a path (workspace-relative or ~/Downloads).",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Directory path, e.g. '.' or 'src'." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "glob",
      description: "Find files matching a glob pattern across the workspace (skips node_modules/.git/dist).",
      parameters: {
        type: "object",
        properties: {
          pattern: { type: "string", description: "Glob pattern like '**/*.tsx' or 'src/*.ts'." },
        },
        required: ["pattern"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "grep",
      description: "Search file contents in the workspace using text or regex.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Text or regex pattern to search for." },
          include: { type: "string", description: "Optional glob filter like '*.ts' or '*.tsx'." },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read a UTF-8 text file from the workspace.",
      parameters: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create or overwrite a UTF-8 text file in the workspace (returns unified diff).",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description: "Replace an exact text snippet inside an existing file (returns unified diff).",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          target: { type: "string" },
          replacement: { type: "string" },
        },
        required: ["path", "target", "replacement"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "git_status",
      description: "Show git branch and changed files in the workspace.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "git_diff",
      description: "Show unstaged git diff summary and patches in the workspace.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "run_command",
      description: "Execute a shell command in the workspace (180s timeout; e.g. npm run build, cargo test, ssh user@host 'cmd').",
      parameters: {
        type: "object",
        properties: { command: { type: "string" } },
        required: ["command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "start_background",
      description: "Start a long-running command or dev server in the background (e.g. npm run dev, docker build). Returns a task_id.",
      parameters: {
        type: "object",
        properties: { command: { type: "string" } },
        required: ["command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "task_status",
      description: "List all background tasks or inspect the status and recent log output of a specific task_id.",
      parameters: {
        type: "object",
        properties: { task_id: { type: "string", description: "Optional task ID like 'bg-1'." } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "kill_task",
      description: "Stop a running background task by task_id (sends SIGTERM).",
      parameters: {
        type: "object",
        properties: { task_id: { type: "string" } },
        required: ["task_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "browser_navigate",
      description: "Open a URL in the built-in headless Chrome (Playwright) browser and return title + text.",
      parameters: {
        type: "object",
        properties: { url: { type: "string", description: "Full http:// or https:// URL." } },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "browser_snapshot",
      description: "Inspect the current browser page: URL, title, interactive elements with selectors, and visible text.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "browser_click",
      description: "Click an element on the current browser page by CSS selector or visible text.",
      parameters: {
        type: "object",
        properties: {
          selector: { type: "string", description: "CSS selector (optional if text provided)." },
          text: { type: "string", description: "Visible text to click (optional if selector provided)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "browser_type",
      description: "Fill an input/textarea on the current browser page and optionally press Enter.",
      parameters: {
        type: "object",
        properties: {
          selector: { type: "string", description: "CSS selector for the input." },
          text: { type: "string", description: "Text to type." },
          submit: { type: "boolean", description: "Press Enter after typing." },
        },
        required: ["selector", "text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "browser_screenshot",
      description: "Take a PNG screenshot of the current browser page and attach it visually in chat.",
      parameters: {
        type: "object",
        properties: { full_page: { type: "boolean", description: "Capture full scrollable page." } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description: "Search the live internet and return top titles, URLs, and snippets.",
      parameters: {
        type: "object",
        properties: { query: { type: "string", description: "Search query." } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "fetch_url",
      description: "Fetch a public http/https webpage or JSON endpoint and return readable text.",
      parameters: {
        type: "object",
        properties: { url: { type: "string", description: "Full http:// or https:// URL." } },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_plan",
      description: "Display/update a live step-by-step checklist in chat while completing a multi-step task.",
      parameters: {
        type: "object",
        properties: {
          steps: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                status: { type: "string", enum: ["pending", "in_progress", "done"] },
              },
              required: ["title", "status"],
            },
          },
        },
        required: ["steps"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "spawn_subagent",
      description: "Delegate a focused read/search/research subtask to a child agent session and return its summary.",
      parameters: {
        type: "object",
        properties: {
          task: { type: "string", description: "Clear self-contained task description for the child agent." },
          role: { type: "string", description: "Optional short role label, e.g. 'Codebase Researcher'." },
        },
        required: ["task"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generate_image",
      description: "Generate an image from a text prompt when an image-capable provider (OpenAI, Gemini, or OpenAI-compatible /images/generations endpoint) is configured. Displays the image inline with a download button.",
      parameters: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Detailed description of the image to generate." },
          size: { type: "string", description: "Image size such as '1024x1024', '1536x1024', or '1024x1536'." },
        },
        required: ["prompt"],
      },
    },
  },
];

export async function executeRemoteTool(params: {
  id: string;
  name: string;
  args: Record<string, unknown>;
  workspacePath: string;
  signal?: AbortSignal;
}): Promise<ToolResult> {
  const { id, name, args, workspacePath, signal } = params;
  const started = performance.now();
  try {
    const res = await fetch("/api/agent/tool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({ name, args, workspacePath }),
    });
    const json = await res.json();
    return {
      tool_call_id: id,
      name,
      args,
      output: String(json?.output ?? "").trim(),
      is_error: Boolean(json?.is_error),
      duration_ms: Math.round(performance.now() - started),
      summary: typeof json?.summary === "string" ? json.summary : undefined,
      diff: typeof json?.diff === "string" ? json.diff : undefined,
      screenshot: typeof json?.screenshot === "string" ? json.screenshot : undefined,
    };
  } catch (err) {
    return {
      tool_call_id: id,
      name,
      args,
      output: err instanceof Error ? err.message : String(err),
      is_error: true,
      duration_ms: Math.round(performance.now() - started),
      summary: "failed",
    };
  }
}

export function formatToolTarget(name: string, args?: Record<string, unknown>): string {
  if (!args) return "";
  if (typeof args.path === "string" && args.path) return args.path;
  if (typeof args.pattern === "string" && args.pattern) return args.pattern;
  if (typeof args.query === "string" && args.query) return `"${args.query}"`;
  if (typeof args.command === "string" && args.command) return args.command;
  if (typeof args.url === "string" && args.url) return args.url;
  if (typeof args.task === "string" && args.task) return args.task.slice(0, 64);
  return name;
}
