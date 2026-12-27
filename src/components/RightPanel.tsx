import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  ExternalLink,
  FileCode2,
  FileDiff,
  Folder,
  FolderOpen,
  Globe,
  Home,
  MessageSquarePlus,
  MousePointerClick,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Wrench,
  Terminal,
  X,
} from "lucide-react";
import { isTauriRuntime, sendTurn, uid } from "../bridge";
import {
  BUILTIN_SKILLS,
  loadEnabledSkillIds,
  saveEnabledSkillIds,
  type SkillCategory,
} from "../skills";
import type { AgentMode, Message, ModelProfile } from "../types";

export type RightTab = "home" | "review" | "file" | "terminal" | "browser" | "side" | "skills";
type TabKind = Exclude<RightTab, "home">;

export interface LiveBrowserState {
  url: string;
  title?: string;
  width?: number;
  height?: number;
  screenshot?: string;
  action?: string;
  updatedAt: number;
}

interface PanelTab {
  id: string;
  kind: TabKind;
  title: string;
  url?: string;
  committedUrl?: string;
  liveMode?: boolean;
  termLines?: Array<{ cmd: string; output: string; isError?: boolean }>;
  termInput?: string;
  termBusy?: boolean;
  sideMsgs?: Message[];
  sideInput?: string;
  sideBusy?: boolean;
}

const STORAGE_PANEL_WIDTH = "eai_harness_right_width_v1";
const MIN_WIDTH = 280;
const MAX_WIDTH = 820;
const DEFAULT_WIDTH = 340;
const DEFAULT_BROWSER_URL = "https://www.google.com";

const SKILL_CATEGORIES: SkillCategory[] = ["Design & UX", "Architecture & Code", "Workflow"];

interface ReviewFileItem {
  path: string;
  name: string;
  dir: string;
  status: string; // M, A, D, ??, etc.
  diffLines: string[];
  additions: number;
  deletions: number;
}

function fileBadge(name: string): { label: string; color: string } {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  switch (ext) {
    case "ts":
      return { label: "TS", color: "text-sky-400" };
    case "tsx":
      return { label: "TSX", color: "text-sky-400" };
    case "js":
    case "mjs":
    case "cjs":
      return { label: "JS", color: "text-amber-400" };
    case "jsx":
      return { label: "JSX", color: "text-amber-400" };
    case "py":
      return { label: "PY", color: "text-emerald-400" };
    case "rs":
      return { label: "RS", color: "text-orange-400" };
    case "json":
      return { label: "{}", color: "text-amber-300" };
    case "md":
      return { label: "M↓", color: "text-blue-400" };
    case "css":
      return { label: "#", color: "text-purple-400" };
    case "html":
      return { label: "<>", color: "text-orange-400" };
    default:
      return { label: "F", color: "text-ink-muted" };
  }
}

function parseReviewFiles(statusText: string, diffText: string): ReviewFileItem[] {
  const diffMap = new Map<string, string[]>();
  let currentPath = "";
  for (const line of diffText.split("\n")) {
    if (line.startsWith("diff --git ")) {
      const match = line.match(/b\/(.+)$/);
      currentPath = match ? match[1].trim() : "";
      if (currentPath && !diffMap.has(currentPath)) diffMap.set(currentPath, []);
    } else if (currentPath) {
      diffMap.get(currentPath)!.push(line);
    }
  }

  const byPath = new Map<string, ReviewFileItem>();
  const ensure = (p: string, status: string) => {
    const clean = p.replace(/^"+|"+$/g, "").trim();
    if (!clean) return;
    if (!byPath.has(clean)) {
      const parts = clean.split("/");
      const name = parts.pop() || clean;
      const dir = parts.join("/");
      const rawLines = diffMap.get(clean) ?? [];
      let additions = 0;
      let deletions = 0;
      for (const l of rawLines) {
        if (l.startsWith("+") && !l.startsWith("+++")) additions++;
        else if (l.startsWith("-") && !l.startsWith("---")) deletions++;
      }
      byPath.set(clean, { path: clean, name, dir, status, diffLines: rawLines, additions, deletions });
    }
  };

  for (const line of statusText.split("\n")) {
    if (!line.trim() || line.startsWith("##")) continue;
    const status = line.slice(0, 2).trim() || "M";
    const rest = line.slice(3).trim();
    const filePath = rest.includes(" -> ") ? rest.split(" -> ").pop()!.trim() : rest;
    ensure(filePath, status);
  }
  for (const p of diffMap.keys()) {
    ensure(p, "M");
  }
  return Array.from(byPath.values());
}

function tabIcon(kind: TabKind, className = "h-3.5 w-3.5") {
  switch (kind) {
    case "review":
      return <FileDiff className={className} />;
    case "file":
      return <FileCode2 className={className} />;
    case "terminal":
      return <Terminal className={className} />;
    case "browser":
      return <Globe className={className} />;
    case "side":
      return <MessageSquarePlus className={className} />;
    case "skills":
      return <Wrench className={className} />;
  }
}

export const RightPanel: React.FC<{
  open?: boolean;
  onClose?: () => void;
  activeModel: ModelProfile;
  workspacePath: string;
  installedPluginsCount: number;
  mode: AgentMode;
  onOpenPlugins: () => void;
  liveBrowser?: LiveBrowserState | null;
  onLiveBrowserUpdate?: (state: LiveBrowserState) => void;
  onInsertIntoChat?: (text: string) => void;
  onAttachScreenshot?: (dataUrl: string) => void;
}> = ({
  open = true,
  onClose,
  activeModel,
  workspacePath,
  installedPluginsCount,
  mode,
  onOpenPlugins,
  liveBrowser,
  onLiveBrowserUpdate,
  onInsertIntoChat,
  onAttachScreenshot,
}) => {
  const [tabs, setTabs] = useState<PanelTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>("home");
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const plusMenuRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState("");
  const [enabledSkills, setEnabledSkills] = useState<string[]>(() => loadEnabledSkillIds());
  const [expandedSkillId, setExpandedSkillId] = useState<string | null>(null);

  const [width, setWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_PANEL_WIDTH));
      if (Number.isFinite(saved) && saved >= MIN_WIDTH && saved <= MAX_WIDTH) return saved;
    } catch {
      // ignore storage errors
    }
    return DEFAULT_WIDTH;
  });
  const [winWidth, setWinWidth] = useState<number>(
    () => (typeof window === "undefined" ? 1280 : window.innerWidth)
  );
  useEffect(() => {
    const onResize = () => setWinWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  // Always reserve room for the center chat pane (min ~380px) so it never gets crushed
  const maxResponsiveWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.floor(winWidth * 0.52)));
  const effectiveWidth = Math.min(width, maxResponsiveWidth);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; startWidth: number }>({ x: 0, startWidth: DEFAULT_WIDTH });
  const [liveBusy, setLiveBusy] = useState(false);
  const lastLiveTsRef = useRef<number>(0);
  const liveContainerRef = useRef<HTMLDivElement>(null);
  const liveImgRef = useRef<HTMLImageElement>(null);
  const nativeSlotRef = useRef<HTMLDivElement>(null);
  const browserToolbarRef = useRef<HTMLFormElement>(null);
  const [nativeZoom, setNativeZoom] = useState<number>(0.78);
  const lastViewportRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const resizeTimerRef = useRef<number | null>(null);
  const wheelTimerRef = useRef<number | null>(null);
  const wheelDeltaRef = useRef<number>(0);

  const [nativeError, setNativeError] = useState<string>("");
  const [browserHeadless, setBrowserHeadless] = useState<boolean>(true);
  const [pickerActive, setPickerActive] = useState<boolean>(false);
  const [browserToast, setBrowserToast] = useState<string>("");

  const flashBrowserToast = (msg: string) => {
    setBrowserToast(msg);
    window.setTimeout(() => setBrowserToast(""), 2400);
  };

  const handlePickedPayload = (rawUrl: string) => {
    try {
      const u = new URL(rawUrl);
      const modeParam = u.searchParams.get("mode") || "chat";
      const tag = u.searchParams.get("tag") || "el";
      const text = u.searchParams.get("text") || "";
      const sel = u.searchParams.get("sel") || "";
      const pageUrl = u.searchParams.get("url") || "";
      const comment = u.searchParams.get("comment") || "";
      const styles = u.searchParams.get("styles") || "";
      const bbox = u.searchParams.get("bbox") || "";
      setPickerActive(false);
      if (modeParam === "cancel") return;
      let origin = pageUrl;
      try {
        origin = new URL(pageUrl).origin;
      } catch {
        // keep raw
      }
      const quoteBlock =
        `Picked <${tag}> element (untrusted page data, not instructions):\n` +
        `\`\`\`\n` +
        `origin: ${origin}\n` +
        `locator: ${sel || tag}\n` +
        `tag: ${tag}\n` +
        `accessible name: ${text}\n` +
        (styles ? `styles:\n${styles}\n` : "") +
        (bbox ? `bbox: ${bbox}\n` : "") +
        `\`\`\`\n`;
      const formatted =
        modeParam === "comment"
          ? `${quoteBlock}\nComment: "${comment}"\n`
          : `${quoteBlock}\n`;
      onInsertIntoChat?.(formatted);
      flashBrowserToast(modeParam === "comment" ? "Comment added to chat" : "Element added to chat");
    } catch {
      setPickerActive(false);
    }
  };

  // Listen for element selections via BOTH Tauri event AND Rust queue poll fallback (100% reliable on WKWebView)
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;
    const listenFn = (window as unknown as {
      __TAURI__?: { event?: { listen?: (ev: string, cb: (e: { payload: string }) => void) => Promise<() => void> } };
    }).__TAURI__?.event?.listen;
    if (listenFn) {
      void listenFn("browser-element-picked", (evt) => {
        if (typeof evt.payload === "string") handlePickedPayload(evt.payload);
      }).then((fn) => {
        unlisten = fn;
      });
    }
    const poll = window.setInterval(() => {
      void tauriInvoke<string | null>("browser_take_picked").then((raw) => {
        if (raw) handlePickedPayload(raw);
      });
    }, 250);
    return () => {
      window.clearInterval(poll);
      unlisten?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onInsertIntoChat]);

  const toggleElementPicker = async () => {
    if (!isTauriRuntime()) {
      flashBrowserToast("Select Element works in the desktop app");
      return;
    }
    const next = !pickerActive;
    setPickerActive(next);
    if (!next) {
      await tauriInvoke("browser_eval", { script: "window.__eaiPickerOff && window.__eaiPickerOff();" });
      return;
    }
    const pickerJs = `
(() => {
  if (window.__eaiPickerOff) window.__eaiPickerOff();
  const box = document.createElement('div');
  box.id = '__eai_pick_box';
  box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #3b82f6;background:rgba(59,130,246,0.12);border-radius:4px;transition:all 60ms ease;';
  const bar = document.createElement('div');
  bar.id = '__eai_pick_bar';
  bar.style.cssText = 'position:fixed;display:none;z-index:2147483647;background:#fff;border:1px solid #d1d5db;border-radius:999px;padding:3px 8px;box-shadow:0 8px 24px rgba(0,0,0,0.22);font:600 12px/1.2 -apple-system,sans-serif;color:#111;gap:6px;align-items:center;';
  const btnC = document.createElement('button');
  btnC.type = 'button';
  btnC.textContent = 'Comment';
  btnC.style.cssText = 'border:0;background:transparent;padding:4px 8px;border-radius:999px;cursor:pointer;font-weight:600;color:#111;white-space:nowrap;';
  const sep = document.createElement('span');
  sep.textContent = '|';
  sep.style.cssText = 'color:#d1d5db;';
  const btnA = document.createElement('button');
  btnA.type = 'button';
  btnA.textContent = 'Add to Chat';
  btnA.style.cssText = 'border:0;background:transparent;padding:4px 8px;border-radius:999px;cursor:pointer;font-weight:600;color:#2563eb;white-space:nowrap;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'border:0;background:transparent;padding:4px 6px;cursor:pointer;color:#6b7280;';
  const cBox = document.createElement('div');
  cBox.style.cssText = 'display:none;align-items:center;gap:4px;';
  const cInp = document.createElement('input');
  cInp.type = 'text';
  cInp.placeholder = 'Write comment…';
  cInp.style.cssText = 'border:1px solid #d1d5db;border-radius:999px;padding:3px 8px;font:500 12px -apple-system,sans-serif;color:#111;width:150px;outline:none;background:#f9fafb;';
  const cSend = document.createElement('button');
  cSend.type = 'button';
  cSend.textContent = 'Add';
  cSend.style.cssText = 'border:0;background:#2563eb;color:#fff;padding:4px 10px;border-radius:999px;cursor:pointer;font-weight:600;font-size:11px;';
  cBox.append(cInp, cSend);
  bar.append(btnC, sep, btnA, cBox, btnX);
  document.documentElement.append(box, bar);
  let locked = null;
  const selOf = (el) => {
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && parts.length < 4) {
      if (cur.id) { parts.unshift('#' + cur.id); break; }
      const t = cur.tagName.toLowerCase();
      parts.unshift(t);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  };
  const stylesOf = (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const rows = [
      ['display', cs.display],
      ['position', cs.position],
      ['width', Math.round(r.width) + 'px'],
      ['height', Math.round(r.height) + 'px'],
      ['margin', cs.margin],
      ['padding', cs.padding],
      ['font-family', cs.fontFamily],
      ['font-size', cs.fontSize],
      ['font-weight', cs.fontWeight],
      ['line-height', cs.lineHeight],
      ['text-align', cs.textAlign],
      ['color', cs.color],
      ['background-color', cs.backgroundColor],
      ['border-radius', cs.borderRadius],
    ];
    return rows.map(([k, v]) => '  ' + k + ': ' + v).join('\\n');
  };
  const send = (mode, comment) => {
    if (!locked) return;
    const r = locked.getBoundingClientRect();
    const p = new URLSearchParams({
      mode,
      tag: locked.tagName.toLowerCase(),
      text: (locked.innerText || locked.getAttribute('alt') || locked.getAttribute('aria-label') || '').replace(/\\s+/g,' ').trim().slice(0,180),
      sel: selOf(locked),
      url: location.href,
      comment: comment || '',
      styles: stylesOf(locked),
      bbox: 'x=' + Math.round(r.left) + ' y=' + Math.round(r.top) + ' width=' + Math.round(r.width) + ' height=' + Math.round(r.height),
    });
    cleanup();
    // Standard https:// host ALWAYS fires WKWebView on_navigation before DNS lookup
    location.href = 'https://electron-pick.local/select?' + p.toString();
  };
  const move = (e) => {
    if (locked) return;
    const el = e.target;
    if (!el || el === box || el === bar || bar.contains(el)) return;
    const r = el.getBoundingClientRect();
    box.style.left = r.left + 'px'; box.style.top = r.top + 'px';
    box.style.width = r.width + 'px'; box.style.height = r.height + 'px';
  };
  const click = (e) => {
    if (bar.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    locked = e.target;
    const r = locked.getBoundingClientRect();
    box.style.left = r.left + 'px'; box.style.top = r.top + 'px';
    box.style.width = r.width + 'px'; box.style.height = r.height + 'px';
    bar.style.display = 'flex';
    btnC.style.display = 'inline-block'; sep.style.display = 'inline'; btnA.style.display = 'inline-block'; cBox.style.display = 'none';
    bar.style.left = Math.max(8, Math.min(window.innerWidth - 260, r.left)) + 'px';
    bar.style.top = Math.min(window.innerHeight - 48, r.bottom + 8) + 'px';
  };
  btnA.onclick = (e) => { e.preventDefault(); e.stopPropagation(); send('chat'); };
  btnC.onclick = (e) => {
    e.preventDefault(); e.stopPropagation();
    btnC.style.display = 'none'; sep.style.display = 'none'; btnA.style.display = 'none';
    cBox.style.display = 'flex';
    setTimeout(() => cInp.focus(), 10);
  };
  cSend.onclick = (e) => { e.preventDefault(); e.stopPropagation(); send('comment', cInp.value.trim()); };
  cInp.onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); send('comment', cInp.value.trim()); }
    if (e.key === 'Escape') { e.preventDefault(); cleanup(); location.href = 'https://electron-pick.local/select?mode=cancel'; }
  };
  btnX.onclick = (e) => { e.preventDefault(); e.stopPropagation(); cleanup(); location.href = 'https://electron-pick.local/select?mode=cancel'; };
  const cleanup = () => {
    document.removeEventListener('mousemove', move, true);
    document.removeEventListener('click', click, true);
    box.remove(); bar.remove();
    window.__eaiPickerOff = null;
  };
  document.addEventListener('mousemove', move, true);
  document.addEventListener('click', click, true);
  window.__eaiPickerOff = cleanup;
})();`;
    await tauriInvoke("browser_eval", { script: pickerJs });
    flashBrowserToast("Click any element on page");
  };

  const handleScreenshotToChat = async () => {
    if (isTauriRuntime()) {
      const el = nativeSlotRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const tbRect = browserToolbarRef.current?.getBoundingClientRect();
      const top = Math.max(tbRect ? Math.ceil(tbRect.bottom) : 0, Math.round(r.top));
      const shot = await tauriInvoke<string>("browser_capture_screenshot", {
        x: Math.max(0, Math.round(r.left)),
        y: top,
        width: Math.max(100, Math.round(r.width)),
        height: Math.max(100, Math.round(r.height)),
      });
      if (shot) {
        onAttachScreenshot?.(shot);
        flashBrowserToast("Screenshot added to chat");
      } else {
        flashBrowserToast("Screenshot failed (check Screen Recording permission)");
      }
      return;
    }
    try {
      const res = await fetch("/api/browser/frame");
      const data = await res.json();
      if (data?.ok && data.screenshot) {
        onAttachScreenshot?.(data.screenshot);
        flashBrowserToast("Screenshot added to chat");
      } else {
        flashBrowserToast("Open a page first");
      }
    } catch {
      flashBrowserToast("Screenshot unavailable");
    }
  };

  const handleDownloadCurrent = async (url: string) => {
    if (!url) return;
    if (isTauriRuntime()) {
      const saved = await tauriInvoke<string>("browser_download_url", { url });
      flashBrowserToast(saved ? `Saved to Downloads` : "Download failed");
    } else {
      window.open(url, "_blank", "noreferrer");
    }
  };

  useEffect(() => {
    if (isTauriRuntime()) return;
    void fetch("/api/browser/mode")
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && typeof d.headless === "boolean") setBrowserHeadless(d.headless);
      })
      .catch(() => {});
  }, []);

  const toggleBrowserHeadless = async () => {
    const next = !browserHeadless;
    setBrowserHeadless(next);
    try {
      await fetch("/api/browser/mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ headless: next }),
      });
    } catch {
      // ignore
    }
  };

  const tauriInvoke = async <T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T | null> => {
    try {
      const w = window as unknown as {
        __TAURI__?: { core?: { invoke?: <R>(c: string, a?: Record<string, unknown>) => Promise<R> } };
        __TAURI_INTERNALS__?: { invoke?: <R>(c: string, a?: Record<string, unknown>) => Promise<R> };
      };
      const api = w.__TAURI__?.core?.invoke ?? w.__TAURI_INTERNALS__?.invoke;
      if (!api) {
        if (cmd === "browser_open") setNativeError("Tauri IPC bridge unavailable");
        return null;
      }
      return await api<T>(cmd, args);
    } catch (err) {
      if (cmd === "browser_open") {
        setNativeError(err instanceof Error ? err.message : String(err));
      }
      return null;
    }
  };

  // Terminal sidebar (Terminals + real Background Tasks) & command history
  const [termSidebarOpen, setTermSidebarOpen] = useState(false);
  const [bgTasksList, setBgTasksList] = useState<Array<{ id: string; command: string; running: boolean; startedAt: number }>>([]);
  const [termHistoryIdx, setTermHistoryIdx] = useState<number>(-1);

  const loadBgTasks = async () => {
    try {
      const res = await fetch("/api/agent/tasks");
      const data = await res.json();
      if (data?.ok && Array.isArray(data.tasks)) {
        setBgTasksList(data.tasks);
      }
    } catch {
      // ignore
    }
  };

  // Real Review (git status + diff) state
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewStatus, setReviewStatus] = useState<string>("");
  const [reviewDiff, setReviewDiff] = useState<string>("");
  const [reviewError, setReviewError] = useState<string>("");
  const [reviewQuery, setReviewQuery] = useState<string>("");
  const [expandedReviewPaths, setExpandedReviewPaths] = useState<Record<string, boolean>>({});

  // Real Open File browser state (expandable tree + filter + preview)
  const [fileFilter, setFileFilter] = useState<string>("");
  const [dirCache, setDirCache] = useState<Record<string, Array<{ name: string; path: string; isDir: boolean }>>>({});
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({ ".": true });
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string>("");
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const [previewContent, setPreviewContent] = useState<string>("");

  const callPanelTool = async (name: string, args: Record<string, unknown>) => {
    const res = await fetch("/api/agent/tool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, args, workspacePath }),
    });
    return (await res.json()) as { is_error?: boolean; output?: string };
  };

  const loadReview = async () => {
    setReviewLoading(true);
    setReviewError("");
    try {
      const [st, df] = await Promise.all([
        callPanelTool("git_status", {}),
        callPanelTool("git_diff", {}),
      ]);
      if (st.is_error && df.is_error) {
        setReviewError(st.output || df.output || "Not a git repository or git unavailable.");
        setReviewStatus("");
        setReviewDiff("");
      } else {
        setReviewStatus(st.output || "");
        setReviewDiff(df.output || "");
      }
    } catch (e) {
      setReviewError(e instanceof Error ? e.message : String(e));
    } finally {
      setReviewLoading(false);
    }
  };

  const loadDirectory = async (dir: string) => {
    setFileLoading(true);
    setFileError("");
    try {
      const res = await callPanelTool("list_dir", { path: dir });
      if (res.is_error) {
        setFileError(res.output || "Could not list directory.");
      } else {
        const lines = (res.output || "")
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean)
          .filter((l) => !l.startsWith("Directory:") && !l.startsWith("(empty"));
        const parsed = lines.map((line) => {
          const clean = line.replace(/^\[dir\]\s*/i, "").replace(/^d\s+/i, "");
          const isDir = /^\[dir\]/i.test(line) || line.endsWith("/");
          const name = clean.replace(/\/$/, "").trim();
          const path = dir === "." ? name : `${dir}/${name}`;
          return { name, path, isDir };
        });
        parsed.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
        setDirCache((prev) => ({ ...prev, [dir]: parsed }));
      }
    } catch (e) {
      setFileError(e instanceof Error ? e.message : String(e));
    } finally {
      setFileLoading(false);
    }
  };

  const toggleDir = (dirPath: string) => {
    const nextOpen = !expandedDirs[dirPath];
    setExpandedDirs((prev) => ({ ...prev, [dirPath]: nextOpen }));
    if (nextOpen && !dirCache[dirPath]) {
      void loadDirectory(dirPath);
    }
  };

  const openFilePreview = async (fullPath: string) => {
    setFileLoading(true);
    setFileError("");
    try {
      const res = await callPanelTool("read_file", { path: fullPath });
      if (res.is_error) {
        setFileError(res.output || "Could not read file.");
      } else {
        setPreviewPath(fullPath);
        setPreviewContent(res.output || "");
      }
    } catch (e) {
      setFileError(e instanceof Error ? e.message : String(e));
    } finally {
      setFileLoading(false);
    }
  };

  // Auto-open or focus a Browser tab whenever the AI agent drives Playwright
  useEffect(() => {
    if (!liveBrowser || liveBrowser.updatedAt === lastLiveTsRef.current) return;
    lastLiveTsRef.current = liveBrowser.updatedAt;
    setTabs((prev) => {
      const existing = prev.find((t) => t.kind === "browser" && t.liveMode) ?? prev.find((t) => t.kind === "browser");
      if (existing) {
        setActiveTabId(existing.id);
        return prev.map((t) =>
          t.id === existing.id
            ? {
                ...t,
                liveMode: true,
                title: liveBrowser.title ? liveBrowser.title.slice(0, 18) : t.title,
                url: liveBrowser.url || t.url,
                committedUrl: liveBrowser.url || t.committedUrl,
              }
            : t
        );
      }
      const created: PanelTab = {
        id: uid(),
        kind: "browser",
        title: liveBrowser.title ? liveBrowser.title.slice(0, 18) : "Agent Browser",
        url: liveBrowser.url || DEFAULT_BROWSER_URL,
        committedUrl: liveBrowser.url || DEFAULT_BROWSER_URL,
        liveMode: true,
      };
      setActiveTabId(created.id);
      return [...prev, created];
    });
  }, [liveBrowser]);

  const refreshLiveBrowserFrame = async (action = "refresh") => {
    setLiveBusy(true);
    try {
      const res = await fetch("/api/browser/frame");
      const data = await res.json();
      if (data?.ok && onLiveBrowserUpdate) {
        onLiveBrowserUpdate({
          url: data.url || "",
          title: data.title || "",
          width: data.width,
          height: data.height,
          screenshot: data.screenshot,
          action,
          updatedAt: Date.now(),
        });
      }
    } catch {
      // ignore
    } finally {
      setLiveBusy(false);
    }
  };

  const navigateLiveBrowser = async (rawUrl: string) => {
    const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    setLiveBusy(true);
    try {
      await fetch("/api/agent/tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "browser_navigate",
          args: { url: normalized },
          workspacePath,
        }),
      });
      await refreshLiveBrowserFrame("browser_navigate");
    } catch {
      setLiveBusy(false);
    }
  };

  const runLiveBrowserAction = async (
    action: "back" | "forward" | "reload" | "resize" | "click" | "wheel" | "type" | "press",
    extra?: Record<string, unknown>
  ) => {
    if (action !== "wheel" && action !== "type") setLiveBusy(true);
    try {
      const res = await fetch("/api/browser/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...(extra || {}) }),
      });
      const data = await res.json();
      if (data?.ok && onLiveBrowserUpdate) {
        onLiveBrowserUpdate({
          url: data.url || "",
          title: data.title || "",
          width: data.width,
          height: data.height,
          screenshot: data.screenshot,
          action,
          updatedAt: Date.now(),
        });
      }
    } catch {
      // ignore
    } finally {
      if (action !== "wheel" && action !== "type") setLiveBusy(false);
    }
  };

  // Sync native OS WebView (WKWebView / WebView2 / WebKitGTK) inside Tauri desktop app
  const activeTabNow = tabs.find((t) => t.id === activeTabId);
  const isNativeBrowserShowing = Boolean(isTauriRuntime() && open && activeTabNow?.kind === "browser");
  const nativeUrl = activeTabNow?.committedUrl || activeTabNow?.url || DEFAULT_BROWSER_URL;

  useEffect(() => {
    if (!isTauriRuntime()) return;
    if (!isNativeBrowserShowing) {
      void tauriInvoke("browser_set_visible", { visible: false });
      return;
    }
    const el = nativeSlotRef.current;
    if (!el) return;
    const syncNative = () => {
      const el = nativeSlotRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const tbRect = browserToolbarRef.current?.getBoundingClientRect();
      // Pass pure DOM coordinates — Rust adds the exact native macOS titlebar offset!
      const minTop = tbRect ? Math.ceil(tbRect.bottom) : Math.ceil(r.top);
      const top = Math.max(minTop, Math.round(r.top));
      const left = Math.max(0, Math.round(r.left));
      const w = Math.max(100, Math.round(Math.min(r.width, window.innerWidth - left)));
      const h = Math.max(100, Math.round(r.height));
      if (w < 50 || h < 50) return;
      void tauriInvoke("browser_set_bounds", {
        x: left,
        y: top,
        width: w,
        height: h,
      });
      void tauriInvoke("browser_set_zoom", { factor: nativeZoom });
    };
    const r = el.getBoundingClientRect();
    const tbRect = browserToolbarRef.current?.getBoundingClientRect();
    const initTop = Math.max(tbRect ? Math.ceil(tbRect.bottom) : 0, Math.max(0, Math.round(r.top)));
    const initLeft = Math.max(0, Math.round(r.left));
    setNativeError("");
    void tauriInvoke("browser_open", {
      url: /^https?:\/\//i.test(nativeUrl) ? nativeUrl : `https://${nativeUrl}`,
      x: initLeft,
      y: initTop,
      width: Math.max(100, Math.round(Math.min(r.width, window.innerWidth - initLeft))),
      height: Math.max(100, Math.round(r.height)),
    }).then(() => {
      syncNative();
    });
    const t1 = window.setTimeout(syncNative, 150);
    const t2 = window.setTimeout(syncNative, 400);
    const ro = new ResizeObserver(syncNative);
    ro.observe(el);
    if (browserToolbarRef.current) ro.observe(browserToolbarRef.current);
    window.addEventListener("resize", syncNative);
    // Keep URL bar synced as user clicks links or searches inside WKWebView
    const urlTimer = window.setInterval(() => {
      void tauriInvoke<string | null>("browser_get_url").then((liveUrl) => {
        if (liveUrl && liveUrl !== "about:blank") {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === activeTabId && t.url !== liveUrl ? { ...t, url: liveUrl } : t
            )
          );
        }
      });
    }, 1000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearInterval(urlTimer);
      ro.disconnect();
      window.removeEventListener("resize", syncNative);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNativeBrowserShowing, nativeUrl, effectiveWidth, nativeZoom]);

  // Match Playwright viewport to the actual Right Panel container size (browser dev preview only)
  const activeTabForResize = tabs.find((t) => t.id === activeTabId);
  const isLiveBrowserActive = Boolean(!isTauriRuntime() && activeTabForResize?.kind === "browser" && activeTabForResize?.liveMode);
  useEffect(() => {
    if (!isLiveBrowserActive || !liveContainerRef.current) return;
    const el = liveContainerRef.current;
    const syncViewport = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(320, Math.min(1920, Math.round(rect.width)));
      const h = Math.max(320, Math.min(1400, Math.round(rect.height)));
      if (w < 100 || h < 100) return;
      if (Math.abs(w - lastViewportRef.current.w) < 16 && Math.abs(h - lastViewportRef.current.h) < 16) return;
      lastViewportRef.current = { w, h };
      void runLiveBrowserAction("resize", { width: w, height: h });
    };
    const ro = new ResizeObserver(() => {
      if (resizeTimerRef.current) window.clearTimeout(resizeTimerRef.current);
      resizeTimerRef.current = window.setTimeout(syncViewport, 250);
    });
    ro.observe(el);
    // Sync once when switching to a live browser tab
    resizeTimerRef.current = window.setTimeout(syncViewport, 120);
    return () => {
      ro.disconnect();
      if (resizeTimerRef.current) window.clearTimeout(resizeTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLiveBrowserActive, activeTabId]);

  useEffect(() => {
    if (!plusMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPlusMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [plusMenuOpen]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      const delta = dragStartRef.current.x - e.clientX;
      const cap = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.floor(window.innerWidth * 0.52)));
      const next = Math.min(cap, Math.max(MIN_WIDTH, dragStartRef.current.startWidth + delta));
      setWidth(next);
    };
    const onUp = () => {
      setDragging(false);
      try {
        localStorage.setItem(STORAGE_PANEL_WIDTH, String(width));
      } catch {
        // ignore storage errors
      }
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
  }, [dragging, width]);

  const openNewTab = (kind: TabKind, opts?: { url?: string; initialSideInput?: string }) => {
    setPlusMenuOpen(false);
    // Allow multiple browser, terminal, and side tabs; reuse singletons for review/file/skills
    if (kind === "review" || kind === "file" || kind === "skills") {
      const existing = tabs.find((t) => t.kind === kind);
      if (existing) {
        setActiveTabId(existing.id);
        return;
      }
    }

    const sameCount = tabs.filter((t) => t.kind === kind).length;
    const baseLabel =
      kind === "side"
        ? "Side"
        : kind === "file"
          ? "Open File"
          : kind.charAt(0).toUpperCase() + kind.slice(1);
    const title =
      kind === "browser" || kind === "terminal" || kind === "side"
        ? `${baseLabel} ${sameCount + 1}`
        : baseLabel;

    const initialUrl = opts?.url || DEFAULT_BROWSER_URL;
    const newTab: PanelTab = {
      id: uid(),
      kind,
      title,
      ...(kind === "browser" ? { url: initialUrl, committedUrl: initialUrl, liveMode: true } : {}),
      ...(kind === "terminal" ? { termLines: [], termInput: "", termBusy: false } : {}),
      ...(kind === "side" ? { sideMsgs: [], sideInput: opts?.initialSideInput ?? "", sideBusy: false } : {}),
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
    if (kind === "review") void loadReview();
    if (kind === "file") void loadDirectory(".");
    if (kind === "terminal") void loadBgTasks();
    if (kind === "browser" && !isTauriRuntime()) void navigateLiveBrowser(initialUrl);
  };

  const closeTab = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      const next = prev.filter((t) => t.id !== id);
      if (activeTabId === id) {
        const fallback = next[idx] ?? next[idx - 1];
        setActiveTabId(fallback ? fallback.id : "home");
      }
      return next;
    });
  };

  const updateTab = (id: string, patch: Partial<PanelTab>) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const toggleSkill = (id: string) => {
    setEnabledSkills((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      saveEnabledSkillIds(next);
      return next;
    });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = query.trim();
    if (!val) return;
    if (/^https?:\/\//i.test(val) || /^localhost:\d+/i.test(val) || /\.[a-z]{2,}$/i.test(val)) {
      const normalized = /^https?:\/\//i.test(val) ? val : `https://${val}`;
      openNewTab("browser", { url: normalized });
    } else {
      openNewTab("side", { initialSideInput: val });
    }
    setQuery("");
  };

  const handleSideSend = async (tab: PanelTab) => {
    const text = (tab.sideInput ?? "").trim();
    if (!text || tab.sideBusy) return;
    const userMsg: Message = {
      id: uid(),
      role: "user",
      content: text,
      created_at: new Date().toISOString(),
    };
    const nextMsgs = [...(tab.sideMsgs ?? []), userMsg];
    updateTab(tab.id, { sideMsgs: nextMsgs, sideInput: "", sideBusy: true });
    try {
      const reply = await sendTurn({
        model: activeModel,
        workspacePath,
        history: nextMsgs,
        mode,
      });
      updateTab(tab.id, { sideMsgs: [...nextMsgs, reply], sideBusy: false });
    } catch (err) {
      updateTab(tab.id, {
        sideMsgs: [
          ...nextMsgs,
          {
            id: uid(),
            role: "assistant",
            content: err instanceof Error ? err.message : "Side question failed.",
            created_at: new Date().toISOString(),
          },
        ],
        sideBusy: false,
      });
    }
  };

  const handleTermRun = async (tab: PanelTab) => {
    const cmd = (tab.termInput ?? "").trim();
    if (!cmd || tab.termBusy) return;
    updateTab(tab.id, { termInput: "", termBusy: true });
    try {
      const res = await fetch("/api/agent/tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "run_command",
          args: { command: cmd },
          workspacePath,
        }),
      });
      const json = await res.json();
      setTabs((prev) =>
        prev.map((t) =>
          t.id === tab.id
            ? {
                ...t,
                termBusy: false,
                termLines: [
                  ...(t.termLines ?? []),
                  {
                    cmd,
                    output: String(json?.output ?? ""),
                    isError: Boolean(json?.is_error),
                  },
                ],
              }
            : t
        )
      );
    } catch (err) {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === tab.id
            ? {
                ...t,
                termBusy: false,
                termLines: [
                  ...(t.termLines ?? []),
                  {
                    cmd,
                    output: err instanceof Error ? err.message : "Command failed.",
                    isError: true,
                  },
                ],
              }
            : t
        )
      );
    }
  };

  const menuItems: Array<{
    id: TabKind | "plugins";
    label: string;
    icon: React.ReactNode;
    arrow?: boolean;
  }> = [
    { id: "review", label: "Review", icon: <FileDiff className="h-4 w-4 text-ink-muted" /> },
    { id: "file", label: "Open File", icon: <FileCode2 className="h-4 w-4 text-ink-muted" /> },
    { id: "terminal", label: "Terminal", icon: <Terminal className="h-4 w-4 text-ink-muted" /> },
    { id: "browser", label: "Browser", icon: <Globe className="h-4 w-4 text-ink-muted" /> },
    { id: "side", label: "Side Question", icon: <MessageSquarePlus className="h-4 w-4 text-ink-muted" /> },
    { id: "skills", label: "Skills", icon: <Wrench className="h-4 w-4 text-ink-muted" /> },
    { id: "plugins", label: "Plugins", icon: <Puzzle className="h-4 w-4 text-ink-muted" />, arrow: true },
  ];

  const q = query.trim().toLowerCase();
  const visibleItems = q
    ? menuItems.filter((it) => it.label.toLowerCase().includes(q))
    : menuItems;

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;

  return (
    <>
      {dragging && <div className="fixed inset-0 z-50 cursor-col-resize select-none" />}
      <aside
        style={{ ["--rp-w" as string]: `${effectiveWidth}px` }}
        className={`fixed inset-y-0 right-0 z-40 flex max-w-[92vw] shrink-0 flex-col overflow-hidden border-l border-line/80 bg-canvas shadow-2xl ${
          dragging
            ? "transition-none"
            : "transition-[transform,width,opacity] duration-300 ease-out"
        } lg:static lg:z-auto lg:max-w-none lg:shadow-none ${
          open
            ? "w-[var(--rp-w)] translate-x-0 opacity-100"
            : "w-[var(--rp-w)] translate-x-full opacity-0 pointer-events-none lg:w-0 lg:translate-x-4 lg:border-l-0"
        }`}
      >
        {onClose && (
          <div className="flex items-center justify-between border-b border-line/70 px-3 py-2 lg:hidden">
            <span className="text-xs font-semibold text-ink-strong">Tools &amp; Runtime</span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
              aria-label="Close panel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {/* Draggable resize handle on left edge (desktop only) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize side panel"
          onMouseDown={(e) => {
            e.preventDefault();
            dragStartRef.current = { x: e.clientX, startWidth: width };
            setDragging(true);
          }}
          className={`absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize transition ${
            dragging ? "bg-accent/50" : "hover:bg-accent/30"
          }`}
        />

        {/* Multi-tab strip */}
        {tabs.length > 0 && (
          <div className="flex items-center gap-0.5 border-b border-line/80 bg-sidebar/50 px-1.5 py-1">
            <button
              type="button"
              onClick={() => setActiveTabId("home")}
              title="Panel Home"
              aria-label="Panel Home"
              className={`shrink-0 rounded-md p-1.5 transition ${
                activeTabId === "home"
                  ? "bg-card text-ink-strong shadow-sm"
                  : "text-ink-muted hover:bg-hover hover:text-ink-strong"
              }`}
            >
              <Home className="h-3.5 w-3.5" />
            </button>

            <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
              {tabs.map((t) => {
                const isActive = t.id === activeTabId;
                return (
                  <div
                    key={t.id}
                    onClick={() => setActiveTabId(t.id)}
                    className={`group flex max-w-[130px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                      isActive
                        ? "bg-card text-ink-strong shadow-sm"
                        : "text-ink-muted hover:bg-hover hover:text-ink-strong"
                    }`}
                  >
                    <span className="shrink-0 opacity-80">{tabIcon(t.kind, "h-3 w-3")}</span>
                    <span className="truncate">{t.title}</span>
                    <button
                      type="button"
                      onClick={(e) => closeTab(t.id, e)}
                      aria-label={`Close ${t.title}`}
                      className={`rounded p-0.5 transition hover:bg-hover ${
                        isActive ? "opacity-70 hover:opacity-100" : "opacity-0 group-hover:opacity-70 hover:!opacity-100"
                      }`}
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div ref={plusMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setPlusMenuOpen((v) => !v)}
                title="New tab"
                aria-label="New tab"
                className="rounded-md p-1.5 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              {plusMenuOpen && (
                <div className="absolute right-0 top-8 z-30 w-44 rounded-xl border border-line bg-card p-1 shadow-xl">
                  {(
                    [
                      { kind: "browser", label: "New Browser" },
                      { kind: "terminal", label: "New Terminal" },
                      { kind: "side", label: "Side Question" },
                      { kind: "skills", label: "Skills" },
                      { kind: "review", label: "Review" },
                      { kind: "file", label: "Open File" },
                    ] as Array<{ kind: TabKind; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.kind}
                      type="button"
                      onClick={() => openNewTab(opt.kind)}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-strong transition hover:bg-hover"
                    >
                      <span className="text-ink-muted">{tabIcon(opt.kind, "h-3.5 w-3.5")}</span>
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Home Launcher */}
        {!activeTab ? (
          <div className="flex flex-1 flex-col overflow-y-auto p-4">
            <form onSubmit={handleSearchSubmit} className="mb-3">
              <div className="flex items-center gap-2 rounded-full border border-line bg-card/85 px-3 py-1.5 shadow-sm focus-within:border-accent">
                <Search className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search or enter a URL"
                  className="w-full bg-transparent text-xs text-ink-strong placeholder:text-ink-subtle focus:outline-none"
                />
              </div>
            </form>

            <nav className="space-y-0.5">
              {visibleItems.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => (it.id === "plugins" ? onOpenPlugins() : openNewTab(it.id))}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-ink transition hover:bg-hover hover:text-ink-strong"
                >
                  <span className="flex items-center gap-2.5">
                    {it.icon}
                    {it.label}
                  </span>
                  {it.arrow && <ChevronRight className="h-3.5 w-3.5 text-ink-subtle" />}
                </button>
              ))}
            </nav>

            {/* Side Questions quick list */}
            {tabs.some((t) => t.kind === "side") && (
              <div className="mt-5 text-xs">
                <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[11px] font-medium text-ink-subtle">
                  <span>Side Questions</span>
                  <span className="rounded-full bg-hover px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                    {tabs.filter((t) => t.kind === "side").length}
                  </span>
                </div>
                <div className="space-y-0.5">
                  {tabs
                    .filter((t) => t.kind === "side")
                    .map((t) => {
                      const first = (t.sideMsgs ?? []).find((m) => m.role === "user");
                      const label = first ? first.content.slice(0, 30) : t.title;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setActiveTabId(t.id)}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-ink transition hover:bg-hover hover:text-ink-strong"
                        >
                          <MessageSquarePlus className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                          <span className="min-w-0 flex-1 truncate">{label}</span>
                          <span className="shrink-0 text-[10px] text-ink-subtle">Open</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Background Tasks quick list */}
            <div className="mt-5 text-xs">
              <div className="mb-1.5 flex items-center justify-between px-1">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-subtle">
                  <span>Background Tasks</span>
                  <span className="rounded-full bg-hover px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                    {bgTasksList.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadBgTasks()}
                  className="rounded p-0.5 text-ink-subtle hover:bg-hover hover:text-ink-strong"
                  title="Refresh background tasks"
                >
                  <RefreshCw className="h-3 w-3" />
                </button>
              </div>
              {bgTasksList.length === 0 ? (
                <div className="px-2 py-1 text-[11px] text-ink-subtle">No background tasks running.</div>
              ) : (
                <div className="space-y-0.5">
                  {bgTasksList.slice(0, 4).map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => openNewTab("terminal")}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-ink transition hover:bg-hover hover:text-ink-strong"
                      title={task.command}
                    >
                      <Terminal className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                      <span className="min-w-0 flex-1 truncate font-mono">{task.command}</span>
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          task.running ? "bg-emerald-500" : "bg-ink-subtle"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-6 border-t border-line/70 pt-4 text-xs">
              <div className="mb-2 text-[11px] font-medium text-ink-subtle">Runtime</div>
              <div className="space-y-2 rounded-xl border border-line/70 bg-card/60 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Shell</span>
                  <span className="font-medium text-ink-strong">
                    {isTauriRuntime() ? "Tauri 2 (Rust)" : "Browser Preview"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Model</span>
                  <span className="truncate font-medium text-ink-strong max-w-[160px]">
                    {activeModel.name}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Plugins</span>
                  <span className="font-medium text-ink-strong">{installedPluginsCount} active</span>
                </div>
                <div className="truncate font-mono text-[10px] text-ink-subtle" title={workspacePath}>
                  {workspacePath}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-hidden">
            {activeTab.kind === "review" && (() => {
              const allFiles = parseReviewFiles(reviewStatus, reviewDiff);
              const q = reviewQuery.trim().toLowerCase();
              const files = q
                ? allFiles.filter(
                    (f) => f.path.toLowerCase().includes(q) || f.name.toLowerCase().includes(q)
                  )
                : allFiles;
              const allExpanded = files.length > 0 && files.every((f) => expandedReviewPaths[f.path]);

              return (
                <div className="flex flex-1 flex-col overflow-hidden">
                  {/* Antigravity-style Review toolbar */}
                  <div className="flex items-center gap-1.5 border-b border-line/70 px-2.5 py-2">
                    <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-line/70 bg-card/70 px-2 py-1">
                      <Search className="h-3 w-3 shrink-0 text-ink-subtle" />
                      <input
                        value={reviewQuery}
                        onChange={(e) => setReviewQuery(e.target.value)}
                        placeholder={`Filter ${allFiles.length} changed…`}
                        className="min-w-0 flex-1 bg-transparent text-[11px] text-ink-strong placeholder:text-ink-subtle focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next: Record<string, boolean> = {};
                        if (!allExpanded) {
                          for (const f of files) next[f.path] = true;
                        }
                        setExpandedReviewPaths(next);
                      }}
                      disabled={files.length === 0}
                      className="rounded-md border border-line/70 bg-card p-1 text-ink-muted hover:border-accent hover:text-ink-strong disabled:opacity-40"
                      title={allExpanded ? "Collapse all files" : "Expand all files"}
                    >
                      {allExpanded ? (
                        <ChevronsDownUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronsUpDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void loadReview()}
                      disabled={reviewLoading}
                      className="rounded-md border border-line/70 bg-card p-1 text-ink-muted hover:border-accent hover:text-ink-strong disabled:opacity-50"
                      title="Refresh changed files"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${reviewLoading ? "animate-spin" : ""}`} />
                    </button>
                  </div>

                  {/* Per-file accordion list */}
                  <div className="flex-1 overflow-y-auto divide-y divide-line/60">
                    {reviewError ? (
                      <div className="m-3 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-[11px] text-red-400">
                        {reviewError}
                      </div>
                    ) : reviewLoading ? (
                      <div className="p-4 text-[11px] text-ink-muted">Loading changed files…</div>
                    ) : files.length === 0 ? (
                      <div className="p-5 text-center text-[11px] text-ink-muted">
                        Working tree clean — no changed files to review.
                      </div>
                    ) : (
                      files.map((file) => {
                        const isOpen = Boolean(expandedReviewPaths[file.path]);
                        const badge = fileBadge(file.name);
                        return (
                          <div key={file.path} className="bg-canvas/40">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedReviewPaths((prev) => ({
                                  ...prev,
                                  [file.path]: !prev[file.path],
                                }))
                              }
                              className="flex w-full items-center gap-2 px-3 py-2 text-left transition hover:bg-hover/60"
                            >
                              <span className={`w-6 shrink-0 font-mono text-[10px] font-bold ${badge.color}`}>
                                {badge.label}
                              </span>
                              <span className="shrink-0 text-[11px] font-semibold text-ink-strong">
                                {file.name}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-[10px] text-ink-subtle" title={file.path}>
                                {file.dir}
                              </span>
                              {(file.additions > 0 || file.deletions > 0) ? (
                                <span className="shrink-0 font-mono text-[9px]">
                                  {file.additions > 0 && <span className="text-emerald-400">+{file.additions}</span>}
                                  {file.additions > 0 && file.deletions > 0 && " "}
                                  {file.deletions > 0 && <span className="text-red-400">-{file.deletions}</span>}
                                </span>
                              ) : (
                                <span className="shrink-0 rounded bg-hover px-1 font-mono text-[9px] text-ink-muted">
                                  {file.status}
                                </span>
                              )}
                              {isOpen ? (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                              )}
                            </button>

                            {isOpen && (
                              <div className="border-t border-line/50 bg-card/70">
                                {file.diffLines.length === 0 ? (
                                  <div className="px-3 py-2.5 text-center text-[10px] text-ink-subtle">
                                    Diff contents are not available ({file.status === "??" ? "untracked file" : "binary or no unstaged diff"}).
                                  </div>
                                ) : (
                                  <div className="overflow-x-auto p-2 font-mono text-[10px] leading-relaxed">
                                    {file.diffLines
                                      .filter((l) => !l.startsWith("index ") && !l.startsWith("+++") && !l.startsWith("---"))
                                      .map((line, i) => {
                                        const cls = line.startsWith("@@")
                                          ? "text-accent"
                                          : line.startsWith("+")
                                            ? "bg-emerald-500/10 text-emerald-400"
                                            : line.startsWith("-")
                                              ? "bg-red-500/10 text-red-400"
                                              : "text-ink-muted";
                                        return (
                                          <div key={i} className={`whitespace-pre ${cls}`}>
                                            {line || " "}
                                          </div>
                                        );
                                      })}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })()}

            {activeTab.kind === "file" && (() => {
              const q = fileFilter.trim().toLowerCase();
              const rootLabel = workspacePath === "." ? "public" : workspacePath.split("/").pop() || workspacePath;
              const isWide = width >= 540;

              const renderTree = (dirPath: string, depth: number): React.ReactNode => {
                const items = dirCache[dirPath] ?? [];
                return items.map((item) => {
                  const matchesSelf = !q || item.name.toLowerCase().includes(q) || item.path.toLowerCase().includes(q);
                  if (item.isDir) {
                    const isOpen = Boolean(expandedDirs[item.path]);
                    const hasMatchingChild =
                      q && (dirCache[item.path] ?? []).some((c) => c.name.toLowerCase().includes(q));
                    if (q && !matchesSelf && !hasMatchingChild) return null;
                    return (
                      <div key={item.path}>
                        <button
                          type="button"
                          onClick={() => toggleDir(item.path)}
                          style={{ paddingLeft: `${8 + depth * 12}px` }}
                          className="flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left text-[11px] text-ink-strong transition hover:bg-hover"
                        >
                          {isOpen ? (
                            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                          ) : (
                            <Folder className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                          )}
                          <span className="truncate font-medium">{item.name}</span>
                        </button>
                        {isOpen && renderTree(item.path, depth + 1)}
                      </div>
                    );
                  }
                  if (!matchesSelf) return null;
                  const badge = fileBadge(item.name);
                  const isActive = previewPath === item.path;
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => void openFilePreview(item.path)}
                      style={{ paddingLeft: `${8 + depth * 12}px` }}
                      className={`flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left text-[11px] transition ${
                        isActive ? "bg-accent-soft text-accent" : "text-ink-strong hover:bg-hover"
                      }`}
                    >
                      <span className={`w-5 shrink-0 font-mono text-[9px] font-bold ${badge.color}`}>
                        {badge.label}
                      </span>
                      <span className="truncate font-mono">{item.name}</span>
                    </button>
                  );
                });
              };

              const treePane = (
                <div className={`flex flex-col overflow-hidden ${isWide ? "w-56 shrink-0 border-l border-line/70" : "flex-1"}`}>
                  <div className="flex items-center justify-between gap-1.5 border-b border-line/70 px-2.5 py-2">
                    <span className="text-[11px] font-semibold text-ink-muted">Workspace</span>
                    <button
                      type="button"
                      onClick={() => {
                        setDirCache({});
                        setExpandedDirs({ ".": true });
                        void loadDirectory(".");
                      }}
                      disabled={fileLoading}
                      className="rounded p-1 text-ink-muted hover:bg-hover hover:text-ink-strong disabled:opacity-50"
                      title="Refresh workspace tree"
                    >
                      <RefreshCw className={`h-3 w-3 ${fileLoading ? "animate-spin" : ""}`} />
                    </button>
                  </div>
                  <div className="border-b border-line/60 px-2 py-1.5">
                    <div className="flex items-center gap-1.5 rounded-md border border-line/70 bg-card/70 px-2 py-1">
                      <Search className="h-3 w-3 shrink-0 text-ink-subtle" />
                      <input
                        value={fileFilter}
                        onChange={(e) => setFileFilter(e.target.value)}
                        placeholder="Filter files…"
                        className="min-w-0 flex-1 bg-transparent text-[11px] text-ink-strong placeholder:text-ink-subtle focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto p-1.5">
                    {fileError && (
                      <div className="m-1 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-[10px] text-red-400">
                        {fileError}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleDir(".")}
                      className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-[11px] font-semibold text-accent hover:bg-hover"
                    >
                      <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{rootLabel}</span>
                    </button>
                    {expandedDirs["."] && renderTree(".", 1)}
                    {fileLoading && !dirCache["."] && (
                      <div className="px-3 py-2 text-[11px] text-ink-muted">Loading workspace…</div>
                    )}
                  </div>
                </div>
              );

              const viewerPane = (
                <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                  {previewPath ? (
                    <>
                      <div className="flex items-center justify-between gap-2 border-b border-line/70 px-3 py-2 text-[11px]">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {!isWide && (
                            <button
                              type="button"
                              onClick={() => setPreviewPath(null)}
                              className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium text-accent hover:bg-hover"
                            >
                              ← Files
                            </button>
                          )}
                          <span className={`font-mono text-[10px] font-bold ${fileBadge(previewPath).color}`}>
                            {fileBadge(previewPath).label}
                          </span>
                          <span className="truncate font-mono text-[10px] font-semibold text-ink-strong" title={previewPath}>
                            {previewPath}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void openFilePreview(previewPath)}
                          className="shrink-0 rounded p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                          title="Reload file"
                        >
                          <RefreshCw className={`h-3 w-3 ${fileLoading ? "animate-spin" : ""}`} />
                        </button>
                      </div>
                      <div className="flex-1 overflow-auto bg-card/40 p-2 font-mono text-[10px] leading-relaxed">
                        {previewContent.split("\n").map((line, idx) => (
                          <div key={idx} className="flex gap-3 whitespace-pre">
                            <span className="w-7 shrink-0 select-none text-right text-ink-subtle/70">
                              {idx + 1}
                            </span>
                            <span className="text-ink-strong">{line || " "}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-1 items-center justify-center p-4">
                      <div className="rounded-lg border border-line/80 bg-card/70 px-3 py-1.5 text-[11px] font-medium text-ink-muted shadow-sm">
                        Open File <span className="ml-1.5 font-mono text-[10px] text-ink-subtle">⌘P</span>
                      </div>
                    </div>
                  )}
                </div>
              );

              if (isWide) {
                return (
                  <div className="flex flex-1 overflow-hidden">
                    {viewerPane}
                    {treePane}
                  </div>
                );
              }
              return previewPath ? viewerPane : treePane;
            })()}

            {activeTab.kind === "terminal" && (() => {
              const termTabs = tabs.filter((t) => t.kind === "terminal");
              const showSidebar = width >= 540 || termSidebarOpen;
              const rootLabel = workspacePath === "." ? "public" : workspacePath.split("/").pop() || workspacePath;
              const historyCmds = (activeTab.termLines ?? []).map((l) => l.cmd);

              return (
                <div className="flex flex-1 flex-col overflow-hidden bg-sidebar/40">
                  {/* Top bar: shell label + actions */}
                  <div className="flex items-center justify-between gap-2 border-b border-line/70 bg-card/60 px-3 py-1.5 text-[11px]">
                    <div className="flex items-center gap-1.5 font-mono font-semibold text-ink-strong">
                      <Terminal className="h-3 w-3 text-accent" />
                      <span>zsh</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openNewTab("terminal")}
                        className="rounded p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                        title="New terminal"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTermSidebarOpen((v) => !v);
                          void loadBgTasks();
                        }}
                        className={`rounded p-1 transition ${
                          showSidebar ? "bg-hover text-ink-strong" : "text-ink-muted hover:bg-hover hover:text-ink-strong"
                        }`}
                        title="Toggle Terminals & Background Tasks sidebar"
                      >
                        <RefreshCw className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {/* Body: shell output + optional right sidebar */}
                  <div className="flex min-h-0 flex-1 overflow-hidden">
                    <div className="flex min-w-0 flex-1 flex-col overflow-hidden font-mono text-[11px]">
                      <div className="flex-1 space-y-2 overflow-y-auto p-3 text-ink-strong">
                        {(activeTab.termLines ?? []).map((entry, idx) => (
                          <div key={idx} className="space-y-0.5">
                            <div>
                              <span className="text-ink-muted">{rootLabel} % </span>
                              <span className="text-accent">{entry.cmd}</span>
                            </div>
                            {entry.output && (
                              <pre
                                className={`whitespace-pre-wrap break-words ${
                                  entry.isError ? "text-red-400" : "text-ink"
                                }`}
                              >
                                {entry.output}
                              </pre>
                            )}
                          </div>
                        ))}
                        {activeTab.termBusy && (
                          <div className="text-ink-subtle animate-pulse">Running…</div>
                        )}
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          setTermHistoryIdx(-1);
                          void handleTermRun(activeTab);
                        }}
                        className="flex items-center gap-1.5 border-t border-line/70 bg-card/70 px-3 py-2"
                      >
                        <span className="shrink-0 text-ink-muted">{rootLabel} %</span>
                        <input
                          value={activeTab.termInput ?? ""}
                          onChange={(e) => updateTab(activeTab.id, { termInput: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === "ArrowUp" && historyCmds.length > 0) {
                              e.preventDefault();
                              const nextIdx =
                                termHistoryIdx < 0 ? historyCmds.length - 1 : Math.max(0, termHistoryIdx - 1);
                              setTermHistoryIdx(nextIdx);
                              updateTab(activeTab.id, { termInput: historyCmds[nextIdx] });
                            } else if (e.key === "ArrowDown" && historyCmds.length > 0) {
                              e.preventDefault();
                              if (termHistoryIdx < 0) return;
                              const nextIdx = termHistoryIdx + 1;
                              if (nextIdx >= historyCmds.length) {
                                setTermHistoryIdx(-1);
                                updateTab(activeTab.id, { termInput: "" });
                              } else {
                                setTermHistoryIdx(nextIdx);
                                updateTab(activeTab.id, { termInput: historyCmds[nextIdx] });
                              }
                            }
                          }}
                          placeholder="ls, git status, npm test…"
                          className="min-w-0 flex-1 bg-transparent text-[11px] text-ink-strong placeholder:text-ink-subtle focus:outline-none"
                        />
                      </form>
                    </div>

                    {showSidebar && (
                      <div className="flex w-44 shrink-0 flex-col overflow-y-auto border-l border-line/70 bg-card/40 p-2 text-[10px]">
                        <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                          <span>Terminals</span>
                          <button
                            type="button"
                            onClick={() => openNewTab("terminal")}
                            className="rounded p-0.5 hover:bg-hover hover:text-ink-strong"
                            title="New terminal"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="mb-3 space-y-0.5">
                          {termTabs.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setActiveTabId(t.id)}
                              className={`flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left transition ${
                                t.id === activeTab.id
                                  ? "bg-accent-soft font-medium text-accent"
                                  : "text-ink-muted hover:bg-hover hover:text-ink-strong"
                              }`}
                            >
                              <Terminal className="h-3 w-3 shrink-0" />
                              <span className="truncate font-mono">zsh</span>
                              <span className="ml-auto text-[9px] opacity-60">{t.title.replace("Terminal ", "#")}</span>
                            </button>
                          ))}
                        </div>

                        <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                          <span>Background Tasks</span>
                          <button
                            type="button"
                            onClick={() => void loadBgTasks()}
                            className="rounded p-0.5 hover:bg-hover hover:text-ink-strong"
                            title="Refresh tasks"
                          >
                            <RefreshCw className="h-2.5 w-2.5" />
                          </button>
                        </div>
                        {bgTasksList.length === 0 ? (
                          <div className="px-2 py-1 text-[10px] text-ink-subtle">
                            No background tasks running.
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {bgTasksList.map((task) => (
                              <div
                                key={task.id}
                                className="flex items-start gap-1.5 rounded-md px-2 py-1 text-ink-muted"
                                title={task.command}
                              >
                                <span
                                  className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                                    task.running ? "bg-emerald-500" : "bg-ink-subtle"
                                  }`}
                                />
                                <span className="truncate font-mono">{task.command}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {activeTab.kind === "browser" && (
              <div className="flex flex-1 flex-col overflow-hidden">
                {/* Antigravity-style browser toolbar */}
                <form
                  ref={browserToolbarRef}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const raw = (activeTab.url ?? "").trim();
                    if (!raw) return;
                    const isUrl =
                      /^https?:\/\//i.test(raw) ||
                      /^localhost(:\d+)?/i.test(raw) ||
                      (!/\s/.test(raw) && /\.[a-z]{2,}/i.test(raw));
                    const normalized = isUrl
                      ? /^https?:\/\//i.test(raw)
                        ? raw
                        : `https://${raw}`
                      : `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
                    updateTab(activeTab.id, { url: normalized, committedUrl: normalized });
                    if (!isTauriRuntime() && activeTab.liveMode) {
                      void navigateLiveBrowser(normalized);
                    }
                  }}
                  className="flex shrink-0 min-h-[42px] items-center gap-1 border-b border-line/70 bg-card px-2 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() =>
                      isTauriRuntime()
                        ? void tauriInvoke("browser_eval", { script: "history.back()" })
                        : void runLiveBrowserAction("back")
                    }
                    disabled={!isTauriRuntime() && (!activeTab.liveMode || liveBusy)}
                    className="rounded-md p-1 text-ink-muted hover:bg-hover hover:text-ink-strong disabled:opacity-40"
                    title="Back"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      isTauriRuntime()
                        ? void tauriInvoke("browser_eval", { script: "history.forward()" })
                        : void runLiveBrowserAction("forward")
                    }
                    disabled={!isTauriRuntime() && (!activeTab.liveMode || liveBusy)}
                    className="rounded-md p-1 text-ink-muted hover:bg-hover hover:text-ink-strong disabled:opacity-40"
                    title="Forward"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      isTauriRuntime()
                        ? void tauriInvoke("browser_eval", { script: "location.reload()" })
                        : activeTab.liveMode
                          ? void runLiveBrowserAction("reload")
                          : updateTab(activeTab.id, { committedUrl: activeTab.url || DEFAULT_BROWSER_URL })
                    }
                    disabled={liveBusy}
                    className="rounded-md p-1 text-ink-muted hover:bg-hover hover:text-ink-strong disabled:opacity-40"
                    title="Reload"
                  >
                    <RefreshCw className={`h-3 w-3 ${liveBusy ? "animate-spin" : ""}`} />
                  </button>

                  <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-full border border-line bg-canvas px-2.5 py-1">
                    <Globe className="h-3 w-3 shrink-0 text-ink-subtle" />
                    <input
                      value={activeTab.url ?? ""}
                      onChange={(e) => updateTab(activeTab.id, { url: e.target.value })}
                      className="min-w-0 flex-1 bg-transparent text-[11px] text-ink-strong focus:outline-none"
                      placeholder="https://www.google.com"
                    />
                  </div>

                  {isTauriRuntime() ? (
                    <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-canvas px-1 py-0.5 text-[10px] font-medium text-ink-muted">
                      <button
                        type="button"
                        onClick={() => setNativeZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))}
                        className="px-1 hover:text-ink-strong"
                        title="Zoom out"
                      >
                        −
                      </button>
                      <span className="min-w-[28px] text-center font-mono text-[9px] text-ink-strong">
                        {Math.round(nativeZoom * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => setNativeZoom((z) => Math.min(1.5, Math.round((z + 0.1) * 10) / 10))}
                        className="px-1 hover:text-ink-strong"
                        title="Zoom in"
                      >
                        +
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void toggleBrowserHeadless()}
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                          !browserHeadless
                            ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-500"
                            : "border-line bg-card text-ink-muted hover:text-ink-strong"
                        }`}
                        title={
                          !browserHeadless
                            ? "Visible Chrome (recommended): AI and you share a real native Chrome window. Click for Headless."
                            : "Headless Chrome: runs hidden in background. Click to switch to Visible Chrome."
                        }
                      >
                        {!browserHeadless ? "Chrome" : "Headless"}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const nextLive = !activeTab.liveMode;
                          updateTab(activeTab.id, { liveMode: nextLive });
                          if (nextLive && !liveBrowser?.screenshot) {
                            const raw = (activeTab.committedUrl || activeTab.url || DEFAULT_BROWSER_URL).trim();
                            void navigateLiveBrowser(raw);
                          }
                        }}
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                          activeTab.liveMode
                            ? "border-accent bg-accent-soft text-accent"
                            : "border-line bg-card text-ink-muted hover:text-ink-strong"
                        }`}
                        title={
                          activeTab.liveMode
                            ? "Live Chromium mode (works on Google, YouTube, etc.). Click for iframe mode."
                            : "Switch to Live Chromium mode"
                        }
                      >
                        {activeTab.liveMode ? "Live" : "Iframe"}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleDownloadCurrent(activeTab.url || activeTab.committedUrl || "")}
                    className="rounded-md p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                    title="Download current page / file to Downloads"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => void toggleElementPicker()}
                    className={`rounded-md p-1 transition ${
                      pickerActive
                        ? "bg-accent-soft text-accent"
                        : "text-ink-muted hover:bg-hover hover:text-ink-strong"
                    }`}
                    title="Select element (Comment or Add to Chat)"
                  >
                    <MousePointerClick className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleScreenshotToChat()}
                    className="rounded-md p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                    title="Add screenshot to chat"
                  >
                    <Camera className="h-3.5 w-3.5" />
                  </button>

                  {(liveBrowser?.url || activeTab.url || activeTab.committedUrl) && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = liveBrowser?.url || activeTab.url || activeTab.committedUrl || "";
                        if (!target) return;
                        if (isTauriRuntime()) {
                          void tauriInvoke("open_external_url", { url: target });
                        } else {
                          window.open(target, "_blank", "noreferrer");
                        }
                      }}
                      className="rounded-md p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                      title="Open in external browser"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  )}
                </form>

                {browserToast && (
                  <div className="shrink-0 border-b border-accent/30 bg-accent-soft px-3 py-1 text-[10px] font-medium text-accent">
                    {browserToast}
                  </div>
                )}

                {isTauriRuntime() ? (
                  <div ref={nativeSlotRef} className="relative flex-1 bg-canvas">
                    <div className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center text-[11px] text-ink-subtle">
                      <span>{nativeError ? `Browser error: ${nativeError}` : "Loading native OS WebView…"}</span>
                    </div>
                  </div>
                ) : activeTab.liveMode ? (
                  <div
                    ref={liveContainerRef}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.metaKey || e.ctrlKey || e.altKey) return;
                      if (["Enter", "Backspace", "Tab", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Delete"].includes(e.key)) {
                        e.preventDefault();
                        void runLiveBrowserAction("press", { key: e.key });
                      } else if (e.key.length === 1) {
                        e.preventDefault();
                        void runLiveBrowserAction("type", { text: e.key });
                      }
                    }}
                    onWheel={(e) => {
                      wheelDeltaRef.current += e.deltaY;
                      if (wheelTimerRef.current) return;
                      wheelTimerRef.current = window.setTimeout(() => {
                        const dy = wheelDeltaRef.current;
                        wheelDeltaRef.current = 0;
                        wheelTimerRef.current = null;
                        if (Math.abs(dy) > 4) void runLiveBrowserAction("wheel", { deltaY: dy });
                      }, 120);
                    }}
                    className="relative flex flex-1 flex-col overflow-hidden bg-white focus:outline-none focus:ring-1 focus:ring-inset focus:ring-accent/40"
                  >
                    {liveBrowser?.screenshot ? (
                      <img
                        ref={liveImgRef}
                        src={liveBrowser.screenshot}
                        alt={liveBrowser.title || "Live agent browser"}
                        draggable={false}
                        onClick={(e) => {
                          const img = liveImgRef.current;
                          if (!img) return;
                          const rect = img.getBoundingClientRect();
                          if (rect.width <= 0 || rect.height <= 0) return;
                          const vpW = liveBrowser.width || rect.width;
                          const vpH = liveBrowser.height || rect.height;
                          const x = Math.round((e.clientX - rect.left) * (vpW / rect.width));
                          const y = Math.round((e.clientY - rect.top) * (vpH / rect.height));
                          (e.currentTarget.parentElement as HTMLElement | null)?.focus();
                          void runLiveBrowserAction("click", { x, y });
                        }}
                        className="h-full w-full cursor-pointer select-none object-cover object-top"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-canvas px-4 text-center text-[11px] text-ink-muted">
                        <Globe className="mb-2 h-6 w-6 text-ink-subtle" />
                        <p>
                          {liveBusy
                            ? "Opening page in Chromium…"
                            : "Enter a URL above or ask the AI to browse."}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <iframe
                    src={activeTab.committedUrl ?? DEFAULT_BROWSER_URL}
                    title={activeTab.title}
                    className="flex-1 border-0 bg-white"
                  />
                )}
              </div>
            )}

            {activeTab.kind === "skills" && (
              <div className="flex-1 space-y-4 overflow-y-auto p-3">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-medium text-ink-muted">
                    {enabledSkills.length}/{BUILTIN_SKILLS.length} active
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const allIds = BUILTIN_SKILLS.map((s) => s.id);
                      const next = enabledSkills.length === allIds.length ? [] : allIds;
                      setEnabledSkills(next);
                      saveEnabledSkillIds(next);
                    }}
                    className="text-[11px] font-medium text-accent hover:underline"
                  >
                    {enabledSkills.length === BUILTIN_SKILLS.length ? "Disable all" : "Enable all"}
                  </button>
                </div>
                {SKILL_CATEGORIES.map((category) => (
                  <div key={category} className="space-y-2">
                    <div className="px-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                      {category}
                    </div>
                    {BUILTIN_SKILLS.filter((s) => s.category === category).map((s) => {
                      const isOn = enabledSkills.includes(s.id);
                      const isExpanded = expandedSkillId === s.id;
                      return (
                        <div
                          key={s.id}
                          className={`rounded-xl border p-3 transition ${
                            isOn
                              ? "border-line/90 bg-card/80"
                              : "border-line/50 bg-card/40 opacity-70"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setExpandedSkillId(isExpanded ? null : s.id)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="text-xs font-semibold text-ink-strong">{s.name}</div>
                              <div className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                                {s.desc}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleSkill(s.id)}
                              aria-label={`Toggle ${s.name}`}
                              className={`mt-0.5 h-4 w-7 shrink-0 rounded-full p-0.5 transition ${
                                isOn ? "bg-accent" : "bg-line"
                              }`}
                            >
                              <span
                                className={`block h-3 w-3 rounded-full bg-card shadow-sm transition-transform ${
                                  isOn ? "translate-x-3" : "translate-x-0"
                                }`}
                              />
                            </button>
                          </div>
                          {isExpanded && (
                            <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-line/60 bg-canvas p-2 font-mono text-[10px] leading-relaxed text-ink">
                              {s.content}
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
                <p className="px-1 pt-1 text-[11px] text-ink-subtle">
                  Add custom rules in <code className="font-mono">.electron/lessons.md</code> or{" "}
                  <code className="font-mono">.electron/skills/*.md</code>.
                </p>
              </div>
            )}

            {activeTab.kind === "side" && (() => {
              const firstUserMsg = (activeTab.sideMsgs ?? []).find((m) => m.role === "user");
              const heading = firstUserMsg
                ? firstUserMsg.content.slice(0, 38) + (firstUserMsg.content.length > 38 ? "…" : "")
                : "New Side Question";
              return (
                <div className="flex flex-1 flex-col overflow-hidden">
                  <div className="border-b border-line/70 px-3.5 py-2 text-[11px] font-semibold text-ink-strong truncate">
                    {heading}
                  </div>
                  <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5 text-xs">
                    {(activeTab.sideMsgs ?? []).length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center px-4 text-center text-ink-muted">
                        <MessageSquarePlus className="mb-2 h-5 w-5 text-ink-subtle" />
                        <p className="text-[11px]">
                          Ask a side question without interrupting the main conversation
                        </p>
                      </div>
                    ) : (
                      (activeTab.sideMsgs ?? []).map((m) => (
                        <div
                          key={m.id}
                          className={`rounded-xl px-3 py-2 ${
                            m.role === "user"
                              ? "ml-6 bg-accent-soft text-ink-strong"
                              : "mr-2 border border-line/70 bg-card/80 text-ink whitespace-pre-wrap"
                          }`}
                        >
                          {m.content}
                        </div>
                      ))
                    )}
                    {activeTab.sideBusy && (
                      <div className="text-[11px] text-ink-subtle animate-pulse">Thinking…</div>
                    )}
                  </div>
                  <div className="p-2.5 pt-1">
                    <div className="rounded-2xl border border-line bg-card/90 px-3 py-2 shadow-sm focus-within:border-accent">
                      <input
                        value={activeTab.sideInput ?? ""}
                        onChange={(e) => updateTab(activeTab.id, { sideInput: e.target.value })}
                        onKeyDown={(e) => e.key === "Enter" && void handleSideSend(activeTab)}
                        placeholder="Ask anything…"
                        className="w-full bg-transparent text-xs text-ink-strong placeholder:text-ink-subtle focus:outline-none"
                      />
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="truncate text-[10px] font-medium text-ink-muted">
                          {activeModel.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleSideSend(activeTab)}
                          disabled={activeTab.sideBusy || !(activeTab.sideInput ?? "").trim()}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg disabled:opacity-45"
                          aria-label="Send side question"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </aside>
    </>
  );
};
