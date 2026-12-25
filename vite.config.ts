import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { exec } from "node:child_process";

function resolveSafe(workspaceRoot: string, rawPath: string): string {
  const root = path.resolve(
    !workspaceRoot || workspaceRoot === "." ? process.cwd() : workspaceRoot.replace(/^~(?=$|\/)/, os.homedir())
  );
  const expanded = (rawPath || ".").replace(/^~(?=$|\/)/, os.homedir());
  const resolved = path.isAbsolute(expanded) ? path.resolve(expanded) : path.resolve(root, expanded);
  const downloads = path.resolve(os.homedir(), "Downloads");
  if (!resolved.startsWith(root) && !resolved.startsWith(downloads)) {
    throw new Error(`Path escapes workspace root (${root}): ${resolved}`);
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

function localAgentPlugin(): Plugin {
  return {
    name: "electron-local-agent-api",
    configureServer(server) {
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
            if (name === "list_dir") {
              const target = resolveSafe(ws, String(args.path ?? "."));
              const entries = fs.readdirSync(target, { withFileTypes: true }).map((e) =>
                e.isDirectory() ? `${e.name}/` : e.name
              );
              entries.sort();
              res.end(JSON.stringify({ is_error: false, output: entries.join("\n") }));
              return;
            }
            if (name === "read_file") {
              const target = resolveSafe(ws, String(args.path ?? ""));
              const text = fs.readFileSync(target, "utf8");
              res.end(JSON.stringify({ is_error: false, output: text.slice(0, 12000) }));
              return;
            }
            if (name === "write_file") {
              const target = resolveSafe(ws, String(args.path ?? ""));
              const content = String(args.content ?? "");
              fs.mkdirSync(path.dirname(target), { recursive: true });
              fs.writeFileSync(target, content, "utf8");
              res.end(
                JSON.stringify({ is_error: false, output: `Wrote ${content.length} bytes to ${target}` })
              );
              return;
            }
            if (name === "edit_file") {
              const target = resolveSafe(ws, String(args.path ?? ""));
              const needle = String(args.target ?? "");
              const replacement = String(args.replacement ?? "");
              const cur = fs.readFileSync(target, "utf8");
              if (!needle || !cur.includes(needle)) {
                res.end(JSON.stringify({ is_error: true, output: `Target snippet not found in ${target}` }));
                return;
              }
              fs.writeFileSync(target, cur.replace(needle, replacement), "utf8");
              res.end(JSON.stringify({ is_error: false, output: `Edited ${target} (1 replacement)` }));
              return;
            }
            if (name === "run_command") {
              const cmd = String(args.command ?? "").trim();
              if (!cmd) {
                res.end(JSON.stringify({ is_error: true, output: "Missing command" }));
                return;
              }
              const cwd = resolveSafe(ws, ".");
              exec(cmd, { cwd, timeout: 60000, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
                const combined = [stdout, stderr].filter(Boolean).join("\n").trim().slice(0, 8000);
                if (err) {
                  res.end(
                    JSON.stringify({
                      is_error: true,
                      output: combined || err.message,
                    })
                  );
                } else {
                  res.end(
                    JSON.stringify({
                      is_error: false,
                      output: combined || "(command exited 0 with no output)",
                    })
                  );
                }
              });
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
    },
  },
  build: {
    outDir: "dist",
    target: "es2022",
  },
});
