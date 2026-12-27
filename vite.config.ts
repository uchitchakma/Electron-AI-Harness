import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { exec, spawn, type ChildProcess } from "node:child_process";

interface BgTask {
  id: string;
  command: string;
  cwd: string;
  proc: ChildProcess;
  output: string;
  exitCode: number | null;
  startedAt: number;
  running: boolean;
}

const bgTasks = new Map<string, BgTask>();
let bgCounter = 1;

// Lazy persistent Playwright browser session (reuses installed Google Chrome).
// Defaults to HEADLESS so no external Chrome window pops open unexpectedly.
// Users can toggle to Visible Chrome anytime via the toolbar pill or /api/browser/mode.
let pwBrowser: { isConnected: () => boolean; newContext: (opts?: any) => Promise<any>; close: () => Promise<void> } | null = null;
let pwPage: any = null;
let pwHeadless = true;
let pwCurrentHeadless: boolean | null = null;

async function getBrowserPage(): Promise<any> {
  if (pwBrowser && pwBrowser.isConnected() && pwCurrentHeadless !== pwHeadless) {
    await pwBrowser.close().catch(() => {});
    pwBrowser = null;
    pwPage = null;
  }
  if (pwPage && !pwPage.isClosed?.()) return pwPage;
  const { chromium } = await import("playwright-core");
  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  const executablePath = candidates.find((p) => fs.existsSync(p));
  if (!pwBrowser || !pwBrowser.isConnected()) {
    pwBrowser = await chromium.launch({
      headless: pwHeadless,
      executablePath: executablePath || undefined,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--window-size=1100,800",
      ],
    });
    pwCurrentHeadless = pwHeadless;
  }
  const ctx = pwHeadless
    ? await pwBrowser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })
    : await pwBrowser.newContext({ viewport: null });
  pwPage = await ctx.newPage();
  return pwPage;
}

function resolveSafe(workspaceRoot: string, rawPath: string): string {
  const isDefaultWorkspace =
    !workspaceRoot || workspaceRoot === "." || workspaceRoot.toLowerCase() === "public";
  const root = path.resolve(
    isDefaultWorkspace ? process.cwd() : workspaceRoot.replace(/^~(?=$|\/)/, os.homedir())
  );
  const expanded = (rawPath || ".").replace(/^~(?=$|\/)/, os.homedir());
  const resolved = path.isAbsolute(expanded) ? path.resolve(expanded) : path.resolve(root, expanded);
  const allowedUserDirs = [
    root,
    path.resolve(os.homedir(), "Downloads"),
    path.resolve(os.homedir(), "Desktop"),
    path.resolve(os.homedir(), "Documents"),
  ];
  if (!allowedUserDirs.some((dir) => resolved === dir || resolved.startsWith(dir + path.sep))) {
    throw new Error(`Path escapes allowed directories (${root}): ${resolved}`);
  }
  return resolved;
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const IGNORE_DIRS = new Set([
  "node_modules",
  ".git",
  "target",
  "dist",
  "build",
  ".next",
  ".cache",
  "models",
  "__pycache__",
]);

function walkFiles(rootDir: string, currentDir: string, out: string[], limit = 1500): void {
  if (out.length >= limit) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (out.length >= limit) break;
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      walkFiles(rootDir, path.join(currentDir, entry.name), out, limit);
    } else if (entry.isFile()) {
      out.push(path.relative(rootDir, path.join(currentDir, entry.name)).replace(/\\/g, "/"));
    }
  }
}

function globToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "\u0000")
    .replace(/\*/g, "[^/]*")
    .replace(/\u0000/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`, "i");
}

function makeSimpleDiff(relPath: string, before: string, after: string): string {
  const oldLines = before.split("\n");
  const newLines = after.split("\n");
  let start = 0;
  while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start]) {
    start++;
  }
  let oldEnd = oldLines.length - 1;
  let newEnd = newLines.length - 1;
  while (oldEnd >= start && newEnd >= start && oldLines[oldEnd] === newLines[newEnd]) {
    oldEnd--;
    newEnd--;
  }
  const ctxStart = Math.max(0, start - 2);
  const ctxOldEnd = Math.min(oldLines.length - 1, oldEnd + 2);
  const ctxNewEnd = Math.min(newLines.length - 1, newEnd + 2);
  const lines: string[] = [`--- a/${relPath}`, `+++ b/${relPath}`];
  for (let i = ctxStart; i < start; i++) lines.push(` ${oldLines[i]}`);
  for (let i = start; i <= oldEnd; i++) lines.push(`-${oldLines[i]}`);
  for (let i = start; i <= newEnd; i++) lines.push(`+${newLines[i]}`);
  for (let i = ctxOldEnd - 1; i <= ctxOldEnd; i++) {
    if (i > oldEnd && i < oldLines.length) lines.push(` ${oldLines[i]}`);
  }
  if (lines.length > 80) {
    return lines.slice(0, 80).join("\n") + `\n... (${lines.length - 80} more diff lines)`;
  }
  void ctxNewEnd;
  return lines.join("\n");
}

function localAgentPlugin(): Plugin {
  return {
    name: "electron-local-agent-api",
    configureServer(server) {
      server.middlewares.use("/api/agent/files", (req, res) => {
        res.setHeader("Content-Type", "application/json");
        try {
          const url = new URL(req.url || "/", "http://localhost");
          const ws = url.searchParams.get("workspacePath") || ".";
          const root = resolveSafe(ws, ".");
          const files: string[] = [];
          walkFiles(root, root, files, 1000);
          res.end(JSON.stringify({ is_error: false, files }));
        } catch (err) {
          res.end(
            JSON.stringify({
              is_error: true,
              files: [],
              error: err instanceof Error ? err.message : String(err),
            })
          );
        }
      });

      server.middlewares.use("/api/agent/tool", (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: "Method not allowed" }));
          return;
        }
        let body = "";
        req.on("data", (chunk) => {
          body += chunk;
        });
        req.on("end", () => {
          res.setHeader("Content-Type", "application/json");
          let payload: { name?: string; args?: Record<string, unknown>; workspacePath?: string };
          try {
            payload = JSON.parse(body || "{}");
          } catch {
            res.statusCode = 400;
            res.end(JSON.stringify({ is_error: true, output: "Invalid JSON body" }));
            return;
          }

          const name = payload.name || "";
          const args = payload.args || {};
          const ws = payload.workspacePath || ".";

          try {
            const root = resolveSafe(ws, ".");
            if (name === "list_dir") {
              const target = resolveSafe(ws, String(args.path ?? "."));
              const entries = fs.readdirSync(target, { withFileTypes: true }).map((e) =>
                e.isDirectory() ? `${e.name}/` : e.name
              );
              entries.sort();
              res.end(
                JSON.stringify({
                  is_error: false,
                  output: entries.join("\n"),
                  summary: `${entries.length} entries`,
                })
              );
              return;
            }
            if (name === "glob") {
              const pattern = String(args.pattern ?? "**/*").trim() || "**/*";
              const rx = globToRegex(pattern);
              const allFiles: string[] = [];
              walkFiles(root, root, allFiles, 2000);
              const matched = allFiles.filter(
                (f) => rx.test(f) || (pattern.includes("*") && !pattern.includes("/") && rx.test(path.basename(f)))
              );
              const capped = matched.slice(0, 200);
              res.end(
                JSON.stringify({
                  is_error: false,
                  output: capped.length > 0 ? capped.join("\n") : `No files matched pattern: ${pattern}`,
                  summary: `${matched.length} file${matched.length === 1 ? "" : "s"}`,
                })
              );
              return;
            }
            if (name === "grep") {
              const query = String(args.query ?? args.pattern ?? "").trim();
              if (!query) {
                res.end(JSON.stringify({ is_error: true, output: "Missing grep query" }));
                return;
              }
              const include = String(args.include ?? "").trim();
              const incRx = include ? globToRegex(include) : null;
              let searchRx: RegExp;
              try {
                searchRx = new RegExp(query, "i");
              } catch {
                searchRx = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
              }
              const allFiles: string[] = [];
              walkFiles(root, root, allFiles, 1500);
              const hits: string[] = [];
              for (const rel of allFiles) {
                if (incRx && !incRx.test(rel) && !incRx.test(path.basename(rel))) continue;
                const full = path.join(root, rel);
                let stat: fs.Stats;
                try {
                  stat = fs.statSync(full);
                } catch {
                  continue;
                }
                if (stat.size > 512 * 1024) continue;
                let text = "";
                try {
                  text = fs.readFileSync(full, "utf8");
                } catch {
                  continue;
                }
                if (text.includes("\u0000")) continue;
                const lines = text.split("\n");
                for (let i = 0; i < lines.length; i++) {
                  if (searchRx.test(lines[i])) {
                    hits.push(`${rel}:${i + 1}: ${lines[i].trim().slice(0, 180)}`);
                    if (hits.length >= 120) break;
                  }
                }
                if (hits.length >= 120) break;
              }
              res.end(
                JSON.stringify({
                  is_error: false,
                  output: hits.length > 0 ? hits.join("\n") : `No matches for "${query}"`,
                  summary: `${hits.length} match${hits.length === 1 ? "" : "es"}`,
                })
              );
              return;
            }
            if (name === "read_file") {
              const target = resolveSafe(ws, String(args.path ?? ""));
              const text = fs.readFileSync(target, "utf8");
              const lineCount = text.split("\n").length;
              res.end(
                JSON.stringify({
                  is_error: false,
                  output: text.slice(0, 12000),
                  summary: `${lineCount} lines`,
                })
              );
              return;
            }
            if (name === "write_file") {
              const target = resolveSafe(ws, String(args.path ?? ""));
              const content = String(args.content ?? "");
              const rel = path.relative(root, target).replace(/\\/g, "/");
              const before = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
              fs.mkdirSync(path.dirname(target), { recursive: true });
              fs.writeFileSync(target, content, "utf8");
              const diff = makeSimpleDiff(rel, before, content);
              res.end(
                JSON.stringify({
                  is_error: false,
                  output: `Wrote ${content.length} bytes to ${rel}`,
                  summary: `${content.split("\n").length} lines written`,
                  diff,
                })
              );
              return;
            }
            if (name === "edit_file") {
              const target = resolveSafe(ws, String(args.path ?? ""));
              const rel = path.relative(root, target).replace(/\\/g, "/");
              const needle = String(args.target ?? "");
              const replacement = String(args.replacement ?? "");
              const cur = fs.readFileSync(target, "utf8");
              if (!needle || !cur.includes(needle)) {
                res.end(JSON.stringify({ is_error: true, output: `Target snippet not found in ${rel}` }));
                return;
              }
              const next = cur.replace(needle, replacement);
              fs.writeFileSync(target, next, "utf8");
              const diff = makeSimpleDiff(rel, cur, next);
              res.end(
                JSON.stringify({
                  is_error: false,
                  output: `Edited ${rel} (1 replacement)`,
                  summary: `1 edit`,
                  diff,
                })
              );
              return;
            }
            if (name === "git_status" || name === "git_diff") {
              const cmd =
                name === "git_status" ? "git status --short --branch" : "git diff --stat && git diff";
              exec(cmd, { cwd: root, timeout: 15000, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
                const combined = [stdout, stderr].filter(Boolean).join("\n").trim().slice(0, 10000);
                res.end(
                  JSON.stringify({
                    is_error: Boolean(err),
                    output: combined || (name === "git_diff" ? "(no unstaged changes)" : "(clean)"),
                    summary: err ? "git error" : name === "git_diff" ? "diff" : "status",
                    diff: name === "git_diff" && !err ? combined : undefined,
                  })
                );
              });
              return;
            }
            if (name === "run_command") {
              const cmd = String(args.command ?? "").trim();
              if (!cmd) {
                res.end(JSON.stringify({ is_error: true, output: "Missing command" }));
                return;
              }
              const cwd = resolveSafe(ws, ".");
              const env = {
                ...process.env,
                CI: "1",
                GIT_TERMINAL_PROMPT: "0",
                PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || "/usr/bin:/bin:/usr/sbin:/sbin"}`,
              };
              const child = exec(
                cmd,
                { cwd, env, timeout: 180000, maxBuffer: 8 * 1024 * 1024 },
                (err, stdout, stderr) => {
                  const combined = [stdout, stderr].filter(Boolean).join("\n").trim().slice(0, 24000);
                  if (err) {
                    res.end(
                      JSON.stringify({
                        is_error: true,
                        output: combined || err.message,
                        summary: "exit error",
                      })
                    );
                  } else {
                    res.end(
                      JSON.stringify({
                        is_error: false,
                        output: combined || "(command exited 0 with no output)",
                        summary: "exit 0",
                      })
                    );
                  }
                }
              );
              // Close stdin so interactive prompts (like rm -i) never hang forever
              child.stdin?.end();
              return;
            }
            if (name === "start_background") {
              const cmd = String(args.command ?? "").trim();
              if (!cmd) {
                res.end(JSON.stringify({ is_error: true, output: "Missing command" }));
                return;
              }
              const cwd = resolveSafe(ws, ".");
              const id = `bg-${bgCounter++}`;
              const proc = spawn(cmd, { cwd, shell: true, env: process.env });
              const task: BgTask = {
                id,
                command: cmd,
                cwd,
                proc,
                output: "",
                exitCode: null,
                startedAt: Date.now(),
                running: true,
              };
              const append = (chunk: Buffer) => {
                task.output += chunk.toString("utf8");
                if (task.output.length > 24000) {
                  task.output = task.output.slice(-24000);
                }
              };
              proc.stdout?.on("data", append);
              proc.stderr?.on("data", append);
              proc.on("close", (code) => {
                task.running = false;
                task.exitCode = code ?? 0;
              });
              proc.on("error", (e) => {
                task.running = false;
                task.exitCode = -1;
                task.output += `\n[spawn error] ${e.message}`;
              });
              bgTasks.set(id, task);
              res.end(
                JSON.stringify({
                  is_error: false,
                  output: `Started background task ${id} (PID ${proc.pid ?? "?"}): ${cmd}`,
                  summary: `running · ${id}`,
                })
              );
              return;
            }
            if (name === "task_status") {
              const id = String(args.task_id ?? "").trim();
              if (!id) {
                const list = Array.from(bgTasks.values()).map((t) => {
                  const age = Math.round((Date.now() - t.startedAt) / 1000);
                  return `${t.id} [${t.running ? "running" : `exit ${t.exitCode}`}] (${age}s): ${t.command}`;
                });
                res.end(
                  JSON.stringify({
                    is_error: false,
                    output: list.length > 0 ? list.join("\n") : "No background tasks.",
                    summary: `${list.length} task${list.length === 1 ? "" : "s"}`,
                  })
                );
                return;
              }
              const task = bgTasks.get(id);
              if (!task) {
                res.end(JSON.stringify({ is_error: true, output: `Unknown task_id: ${id}` }));
                return;
              }
              const age = Math.round((Date.now() - task.startedAt) / 1000);
              const tail = task.output.slice(-4000).trim() || "(no output yet)";
              res.end(
                JSON.stringify({
                  is_error: false,
                  output: `Task ${task.id} [${task.running ? "running" : `exit ${task.exitCode}`}] (${age}s)\nCommand: ${task.command}\n---\n${tail}`,
                  summary: task.running ? `running · ${age}s` : `exit ${task.exitCode}`,
                })
              );
              return;
            }
            if (name === "kill_task") {
              const id = String(args.task_id ?? "").trim();
              const task = bgTasks.get(id);
              if (!task) {
                res.end(JSON.stringify({ is_error: true, output: `Unknown task_id: ${id}` }));
                return;
              }
              try {
                task.proc.kill("SIGTERM");
              } catch {
                // ignore if already exited
              }
              task.running = false;
              res.end(
                JSON.stringify({
                  is_error: false,
                  output: `Sent SIGTERM to ${id} (${task.command})`,
                  summary: "killed",
                })
              );
              return;
            }
            if (name === "browser_navigate") {
              const rawUrl = String(args.url ?? "").trim();
              if (!/^https?:\/\//i.test(rawUrl)) {
                res.end(JSON.stringify({ is_error: true, output: "URL must start with http:// or https://" }));
                return;
              }
              getBrowserPage()
                .then(async (page) => {
                  await page.goto(rawUrl, { waitUntil: "domcontentloaded", timeout: 25000 });
                  await page.waitForTimeout(400);
                  const title = await page.title();
                  const finalUrl = page.url();
                  const text = await page.evaluate(() => (document.body?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 2500));
                  res.end(
                    JSON.stringify({
                      is_error: false,
                      output: `URL: ${finalUrl}\nTitle: ${title}\n---\n${text}`,
                      summary: title ? title.slice(0, 28) : "loaded",
                    })
                  );
                })
                .catch((e) =>
                  res.end(
                    JSON.stringify({
                      is_error: true,
                      output: e instanceof Error ? e.message : String(e),
                      summary: "nav error",
                    })
                  )
                );
              return;
            }
            if (name === "browser_snapshot") {
              getBrowserPage()
                .then(async (page) => {
                  const snap = await page.evaluate(() => {
                    const url = location.href;
                    const title = document.title;
                    const els = Array.from(document.querySelectorAll("a,button,input,textarea,select,[role=button]"))
                      .slice(0, 50)
                      .map((el, i) => {
                        const tag = el.tagName.toLowerCase();
                        const text = (
                          (el as HTMLElement).innerText ||
                          el.getAttribute("aria-label") ||
                          el.getAttribute("placeholder") ||
                          el.getAttribute("name") ||
                          ""
                        )
                          .replace(/\s+/g, " ")
                          .trim()
                          .slice(0, 60);
                        const id = el.id ? `#${el.id}` : "";
                        const nm = el.getAttribute("name") ? `[name="${el.getAttribute("name")}"]` : "";
                        return `${i + 1}. <${tag}${id || nm}> ${text}`;
                      });
                    const body = (document.body?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 2200);
                    return `URL: ${url}\nTitle: ${title}\n\nInteractive Elements:\n${els.join("\n")}\n\nPage Text:\n${body}`;
                  });
                  res.end(JSON.stringify({ is_error: false, output: snap, summary: "snapshot" }));
                })
                .catch((e) =>
                  res.end(
                    JSON.stringify({
                      is_error: true,
                      output: e instanceof Error ? e.message : String(e),
                    })
                  )
                );
              return;
            }
            if (name === "browser_click") {
              const selector = String(args.selector ?? "").trim();
              const text = String(args.text ?? "").trim();
              if (!selector && !text) {
                res.end(JSON.stringify({ is_error: true, output: "Provide selector or text to click." }));
                return;
              }
              getBrowserPage()
                .then(async (page) => {
                  if (selector) await page.locator(selector).first().click({ timeout: 10000 });
                  else await page.getByText(text, { exact: false }).first().click({ timeout: 10000 });
                  await page.waitForTimeout(350);
                  res.end(
                    JSON.stringify({
                      is_error: false,
                      output: `Clicked ${selector || text}. Now at: ${page.url()} (${await page.title()})`,
                      summary: "clicked",
                    })
                  );
                })
                .catch((e) =>
                  res.end(
                    JSON.stringify({
                      is_error: true,
                      output: e instanceof Error ? e.message : String(e),
                    })
                  )
                );
              return;
            }
            if (name === "browser_type") {
              const selector = String(args.selector ?? "").trim();
              const value = String(args.text ?? args.value ?? "");
              const submit = Boolean(args.submit);
              if (!selector) {
                res.end(JSON.stringify({ is_error: true, output: "Missing selector for browser_type." }));
                return;
              }
              getBrowserPage()
                .then(async (page) => {
                  const loc = page.locator(selector).first();
                  await loc.fill(value, { timeout: 10000 });
                  if (submit) await loc.press("Enter");
                  await page.waitForTimeout(350);
                  res.end(
                    JSON.stringify({
                      is_error: false,
                      output: `Typed into ${selector}${submit ? " and pressed Enter" : ""}. URL: ${page.url()}`,
                      summary: submit ? "typed+enter" : "typed",
                    })
                  );
                })
                .catch((e) =>
                  res.end(
                    JSON.stringify({
                      is_error: true,
                      output: e instanceof Error ? e.message : String(e),
                    })
                  )
                );
              return;
            }
            if (name === "browser_screenshot") {
              const fullPage = Boolean(args.full_page);
              getBrowserPage()
                .then(async (page) => {
                  const buf: Buffer = await page.screenshot({ type: "png", fullPage });
                  const dataUrl = `data:image/png;base64,${buf.toString("base64")}`;
                  const title = await page.title();
                  res.end(
                    JSON.stringify({
                      is_error: false,
                      output: `Captured screenshot of ${page.url()} (${title}) · ${Math.round(buf.length / 1024)} KB`,
                      summary: `${Math.round(buf.length / 1024)} KB png`,
                      screenshot: dataUrl,
                    })
                  );
                })
                .catch((e) =>
                  res.end(
                    JSON.stringify({
                      is_error: true,
                      output: e instanceof Error ? e.message : String(e),
                    })
                  )
                );
              return;
            }
            if (name === "web_search") {
              const query = String(args.query ?? "").trim();
              if (!query) {
                res.end(JSON.stringify({ is_error: true, output: "Missing query" }));
                return;
              }
              const runSearch = async () => {
                const lines: string[] = [];
                const [ddgRes, wikiRes, hnRes] = await Promise.allSettled([
                  fetch(
                    `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1`,
                    { signal: AbortSignal.timeout(8000) }
                  ).then((r) => r.json()),
                  fetch(
                    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=4`,
                    {
                      headers: { "User-Agent": "ElectronHarness/1.0" },
                      signal: AbortSignal.timeout(8000),
                    }
                  ).then((r) => r.json()),
                  fetch(
                    `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=4`,
                    { signal: AbortSignal.timeout(8000) }
                  ).then((r) => r.json()),
                ]);

                if (ddgRes.status === "fulfilled" && ddgRes.value?.AbstractText) {
                  lines.push(
                    `[DuckDuckGo Summary]\n${ddgRes.value.AbstractText}\n${ddgRes.value.AbstractURL || ""}`.trim()
                  );
                }

                if (wikiRes.status === "fulfilled") {
                  const hits: Array<{ title?: string; snippet?: string }> =
                    wikiRes.value?.query?.search ?? [];
                  for (const h of hits.slice(0, 4)) {
                    if (!h.title) continue;
                    const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, "_"))}`;
                    lines.push(`[Wikipedia] ${h.title}\n${url}\n${stripHtml(h.snippet || "")}`);
                  }
                }

                if (hnRes.status === "fulfilled") {
                  const hits: Array<{ title?: string; url?: string; objectID?: string }> =
                    hnRes.value?.hits ?? [];
                  for (const h of hits.slice(0, 4)) {
                    if (!h.title) continue;
                    const url =
                      h.url || `https://news.ycombinator.com/item?id=${h.objectID || ""}`;
                    lines.push(`[Web/HN] ${h.title}\n${url}`);
                  }
                }

                return lines.length > 0
                  ? lines.join("\n\n").slice(0, 7500)
                  : "No public search results found. Try fetch_url with a specific URL.";
              };
              runSearch()
                .then((out) => res.end(JSON.stringify({ is_error: false, output: out })))
                .catch((e) =>
                  res.end(
                    JSON.stringify({
                      is_error: true,
                      output: e instanceof Error ? e.message : String(e),
                    })
                  )
                );
              return;
            }
            if (name === "fetch_url") {
              const rawUrl = String(args.url ?? "").trim();
              if (!/^https?:\/\//i.test(rawUrl)) {
                res.end(JSON.stringify({ is_error: true, output: "URL must start with http:// or https://" }));
                return;
              }
              fetch(rawUrl, {
                headers: { "User-Agent": "Mozilla/5.0 (compatible; ElectronHarness/1.0)" },
                signal: AbortSignal.timeout(12000),
              })
                .then(async (r) => {
                  if (!r.ok) throw new Error(`Fetch HTTP ${r.status}`);
                  const ct = r.headers.get("content-type") || "";
                  const raw = await r.text();
                  const text = ct.includes("html") ? stripHtml(raw) : raw.trim();
                  res.end(JSON.stringify({ is_error: false, output: text.slice(0, 8000) }));
                })
                .catch((e) => {
                  res.end(
                    JSON.stringify({
                      is_error: true,
                      output: e instanceof Error ? e.message : String(e),
                    })
                  );
                });
              return;
            }
            res.end(JSON.stringify({ is_error: true, output: `Unknown tool: ${name}` }));
          } catch (err) {
            res.end(
              JSON.stringify({
                is_error: true,
                output: err instanceof Error ? err.message : String(err),
              })
            );
          }
        });
      });

      // Read or toggle Playwright browser mode (Visible Chrome vs Headless)
      server.middlewares.use("/api/browser/mode", (req: any, res: any) => {
        res.setHeader("Content-Type", "application/json");
        if (req.method === "GET") {
          res.end(
            JSON.stringify({
              ok: true,
              headless: pwHeadless,
              active: Boolean(pwPage && !pwPage.isClosed?.()),
              url: pwPage && !pwPage.isClosed?.() ? pwPage.url() : null,
            })
          );
          return;
        }
        let body = "";
        req.on("data", (chunk: any) => (body += chunk));
        req.on("end", async () => {
          try {
            const parsed = JSON.parse(body || "{}");
            if (typeof parsed.headless === "boolean") {
              pwHeadless = parsed.headless;
            }
            if (parsed.close && pwBrowser) {
              await pwBrowser.close().catch(() => {});
              pwBrowser = null;
              pwPage = null;
            }
            res.end(JSON.stringify({ ok: true, headless: pwHeadless }));
          } catch (err) {
            res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
          }
        });
      });

      // List real background tasks for the Terminal sidebar
      server.middlewares.use("/api/agent/tasks", (_req: any, res: any) => {
        res.setHeader("Content-Type", "application/json");
        const tasks = Array.from(bgTasks.entries()).map(([id, t]) => ({
          id,
          command: t.command,
          running: t.running,
          startedAt: t.startedAt,
        }));
        res.end(JSON.stringify({ ok: true, tasks }));
      });

      // Live Playwright browser interactive actions (back / forward / reload / click / wheel / type / press / resize)
      server.middlewares.use("/api/browser/action", (req: any, res: any) => {
        res.setHeader("Content-Type", "application/json");
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: "Method not allowed" }));
          return;
        }
        let body = "";
        req.on("data", (chunk: any) => (body += chunk));
        req.on("end", async () => {
          try {
            const payload = JSON.parse(body || "{}");
            const { action } = payload;
            if (!pwPage || pwPage.isClosed?.()) {
              res.end(JSON.stringify({ ok: false, error: "No active browser page." }));
              return;
            }
            if (action === "resize") {
              const w = Math.max(320, Math.min(1920, Math.round(Number(payload.width) || 1280)));
              const h = Math.max(320, Math.min(1400, Math.round(Number(payload.height) || 800)));
              await pwPage.setViewportSize({ width: w, height: h }).catch(() => {});
              await pwPage.waitForTimeout(150);
            } else if (action === "back") {
              await pwPage.goBack({ waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
              await pwPage.waitForTimeout(200);
            } else if (action === "forward") {
              await pwPage.goForward({ waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
              await pwPage.waitForTimeout(200);
            } else if (action === "reload") {
              await pwPage.reload({ waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
              await pwPage.waitForTimeout(200);
            } else if (action === "click") {
              const x = Number(payload.x);
              const y = Number(payload.y);
              if (Number.isFinite(x) && Number.isFinite(y)) {
                await pwPage.mouse.click(x, y);
                await pwPage.waitForTimeout(250);
              }
            } else if (action === "wheel") {
              const dy = Number(payload.deltaY) || 0;
              await pwPage.mouse.wheel(0, dy);
              await pwPage.waitForTimeout(120);
            } else if (action === "type") {
              const text = String(payload.text ?? "");
              if (text) await pwPage.keyboard.type(text);
              await pwPage.waitForTimeout(80);
            } else if (action === "press") {
              const key = String(payload.key ?? "");
              if (key) await pwPage.keyboard.press(key);
              await pwPage.waitForTimeout(250);
            }
            const [buf, title] = await Promise.all([
              pwPage.screenshot({ type: "png" }),
              pwPage.title().catch(() => ""),
            ]);
            const vp = pwPage.viewportSize?.() || { width: 1280, height: 800 };
            res.end(
              JSON.stringify({
                ok: true,
                url: pwPage.url(),
                title: title || "",
                width: vp.width,
                height: vp.height,
                screenshot: `data:image/png;base64,${(buf as Buffer).toString("base64")}`,
              })
            );
          } catch (err) {
            res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
          }
        });
      });

      // Live Playwright browser frame snapshot for the inbuilt Right Panel browser
      server.middlewares.use("/api/browser/frame", (_req: any, res: any) => {
        res.setHeader("Content-Type", "application/json");
        if (!pwPage || pwPage.isClosed?.()) {
          res.end(JSON.stringify({ ok: false, active: false }));
          return;
        }
        Promise.all([
          pwPage.screenshot({ type: "png" }),
          pwPage.title().catch(() => ""),
        ])
          .then(([buf, title]) => {
            const vp = pwPage.viewportSize?.() || { width: 1280, height: 800 };
            res.end(
              JSON.stringify({
                ok: true,
                active: true,
                url: pwPage.url(),
                title: title || "",
                width: vp.width,
                height: vp.height,
                screenshot: `data:image/png;base64,${(buf as Buffer).toString("base64")}`,
              })
            );
          })
          .catch((err) => {
            res.end(
              JSON.stringify({
                ok: false,
                active: false,
                error: err instanceof Error ? err.message : String(err),
              })
            );
          });
      });

      // Live MCP JSON-RPC 2.0 HTTP / Streamable HTTP proxy (no CORS issues)
      server.middlewares.use("/api/mcp/call", (req: any, res: any) => {
        res.setHeader("Content-Type", "application/json");
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: "Method not allowed" }));
          return;
        }
        let raw = "";
        req.on("data", (chunk: any) => {
          raw += chunk;
        });
        req.on("end", async () => {
          try {
            const payload = JSON.parse(raw || "{}");
            const url = String(payload.url || "").trim();
            const token = payload.token ? String(payload.token).trim() : "";
            const method = String(payload.method || "").trim();
            const params = payload.params && typeof payload.params === "object" ? payload.params : {};
            if (!/^https?:\/\//i.test(url)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: "Invalid MCP server URL" }));
              return;
            }
            const headers: Record<string, string> = {
              "Content-Type": "application/json",
              Accept: "application/json, text/event-stream",
            };
            if (token) headers.Authorization = `Bearer ${token}`;

            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 30000);
            const upstream = await fetch(url, {
              method: "POST",
              headers,
              signal: controller.signal,
              body: JSON.stringify({
                jsonrpc: "2.0",
                id: Date.now(),
                method,
                params,
              }),
            }).finally(() => clearTimeout(timer));

            const ct = upstream.headers.get("content-type") || "";
            const text = await upstream.text();

            if (!upstream.ok) {
              res.statusCode = upstream.status;
              res.end(
                JSON.stringify({
                  ok: false,
                  error: `HTTP ${upstream.status}: ${text.slice(0, 400) || upstream.statusText}`,
                })
              );
              return;
            }

            let rpc: any = null;
            if (ct.includes("text/event-stream")) {
              const dataLines = text
                .split("\n")
                .map((l) => l.trim())
                .filter((l) => l.startsWith("data:"))
                .map((l) => l.slice(5).trim())
                .filter(Boolean);
              for (let i = dataLines.length - 1; i >= 0; i -= 1) {
                try {
                  const candidate = JSON.parse(dataLines[i]);
                  if (candidate && ("result" in candidate || "error" in candidate)) {
                    rpc = candidate;
                    break;
                  }
                } catch {
                  // skip non-json sse frames
                }
              }
            } else {
              rpc = text ? JSON.parse(text) : {};
            }

            if (rpc?.error) {
              res.statusCode = 400;
              res.end(
                JSON.stringify({
                  ok: false,
                  error: rpc.error.message || JSON.stringify(rpc.error),
                })
              );
              return;
            }

            res.end(JSON.stringify({ ok: true, result: rpc?.result ?? {} }));
          } catch (err) {
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                ok: false,
                error: err instanceof Error ? err.message : String(err),
              })
            );
          }
        });
      });

      // Live image generation proxy for OpenAI-compatible /images/generations endpoints
      server.middlewares.use("/api/media/image", (req: any, res: any) => {
        res.setHeader("Content-Type", "application/json");
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: "Method not allowed" }));
          return;
        }
        let raw = "";
        req.on("data", (chunk: any) => {
          raw += chunk;
        });
        req.on("end", async () => {
          try {
            const payload = JSON.parse(raw || "{}");
            const baseUrl = String(payload.baseUrl || "").trim().replace(/\/+$/, "");
            const apiKey = String(payload.apiKey || "").trim();
            const prompt = String(payload.prompt || "").trim();
            const size = String(payload.size || "1024x1024").trim();
            if (!baseUrl || !prompt) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: "Missing provider baseUrl or prompt." }));
              return;
            }
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

            const imgModel = baseUrl.includes("api.openai.com")
              ? "gpt-image-1"
              : baseUrl.includes("generativelanguage.googleapis.com")
                ? "imagen-3.0-generate-002"
                : String(payload.model || "gpt-image-1");

            const upstream = await fetch(`${baseUrl}/images/generations`, {
              method: "POST",
              headers,
              body: JSON.stringify({ model: imgModel, prompt, size, n: 1 }),
            });
            const data = await upstream.json().catch(() => ({}));
            if (!upstream.ok) {
              res.statusCode = upstream.status;
              res.end(
                JSON.stringify({
                  ok: false,
                  error: data?.error?.message || `HTTP ${upstream.status}`,
                })
              );
              return;
            }
            const first = data?.data?.[0];
            const url = first?.url
              ? String(first.url)
              : first?.b64_json
                ? `data:image/png;base64,${first.b64_json}`
                : "";
            if (!url) {
              res.statusCode = 502;
              res.end(JSON.stringify({ ok: false, error: "Provider returned no image data." }));
              return;
            }
            res.end(JSON.stringify({ ok: true, url, model: imgModel }));
          } catch (err) {
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                ok: false,
                error: err instanceof Error ? err.message : String(err),
              })
            );
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localAgentPlugin()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    proxy: {
      "/api/llama": {
        target: "http://127.0.0.1:8089",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/llama/, ""),
      },
      "/api/opencode": {
        target: "https://opencode.ai/zen/v1",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/opencode/, ""),
      },
      "/api/anthropic": {
        target: "https://api.anthropic.com/v1",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/anthropic/, ""),
      },
      "/api/perplexity": {
        target: "https://api.perplexity.ai",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/perplexity/, ""),
      },
    },
  },
  build: {
    outDir: "dist",
    target: "es2022",
  },
});
