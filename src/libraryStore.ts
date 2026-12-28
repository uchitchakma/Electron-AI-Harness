import type { Conversation, MessageFileAttachment } from "./types";

export type LibraryKind =
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "sheet"
  | "doc"
  | "markdown"
  | "code"
  | "folder"
  | "file";

export type LibrarySource = "attached" | "created" | "uploaded";

export interface LibraryItem {
  /** Deterministic content fingerprint — guarantees duplicate-safe storage. */
  id: string;
  name: string;
  kind: LibraryKind;
  source: LibrarySource;
  sizeLabel: string;
  sizeBytes?: number;
  dataUrl?: string;
  url?: string;
  textContent?: string;
  path?: string;
  mime?: string;
  favorite: boolean;
  conversationIds: string[];
  createdAt: string;
  lastSeenAt: string;
}

const DB_NAME = "eai_harness_library_v1";
const DB_VERSION = 1;
const STORE_NAME = "items";
const STORAGE_DELETED_IDS = "eai_harness_library_deleted_v1";

function getDeletedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_DELETED_IDS);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveDeletedIds(ids: Set<string>): void {
  try {
    localStorage.setItem(STORAGE_DELETED_IDS, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("lastSeenAt", "lastSeenAt", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open library DB"));
  });
}

function fastHash(input: string): string {
  // Fast sampled FNV-1a (handles multi-MB data URLs instantaneously)
  const len = input.length;
  const sample =
    len <= 12288
      ? input
      : input.slice(0, 4096) +
        input.slice(Math.floor(len / 2) - 2048, Math.floor(len / 2) + 2048) +
        input.slice(len - 4096);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < sample.length; i++) {
    const c = sample.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${len.toString(36)}-${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}`;
}

export function classifyLibraryKind(name: string, mime?: string): LibraryKind {
  const m = (mime ?? "").toLowerCase();
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  if (m.startsWith("image/") || /^(png|jpe?g|webp|gif|svg|bmp|ico|heic|heif|tiff?)$/.test(ext)) {
    return "image";
  }
  if (m.startsWith("video/") || /^(mp4|webm|mov|mkv|avi|m4v)$/.test(ext)) {
    return "video";
  }
  if (m.startsWith("audio/") || /^(mp3|wav|m4a|ogg|opus|flac|aac)$/.test(ext)) {
    return "audio";
  }
  if (m === "application/pdf" || ext === "pdf") {
    return "pdf";
  }
  if (/^(csv|tsv|xlsx?|ods|numbers)$/.test(ext) || m.includes("spreadsheet") || m.includes("csv")) {
    return "sheet";
  }
  if (/^(md|mdx)$/.test(ext)) {
    return "markdown";
  }
  if (/^(docx?|odt|rtf|txt|pages)$/.test(ext) || m.includes("wordprocessing")) {
    return "doc";
  }
  if (
    /^(js|jsx|ts|tsx|py|rs|go|java|kt|swift|c|cpp|h|hpp|php|rb|html?|css|scss|json|ya?ml|toml|xml|sql|sh|zsh|bash)$/.test(
      ext
    )
  ) {
    return "code";
  }
  return "file";
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function computeLibraryFingerprint(input: {
  name: string;
  kind: LibraryKind;
  dataUrl?: string;
  url?: string;
  textContent?: string;
  path?: string;
  sizeLabel?: string;
}): string {
  if (input.dataUrl) {
    return `data:${fastHash(input.dataUrl)}`;
  }
  if (input.textContent) {
    return `txt:${input.kind}:${fastHash(input.textContent)}`;
  }
  if (input.url) {
    const clean = input.url.trim();
    return clean.startsWith("data:") ? `data:${fastHash(clean)}` : `url:${fastHash(clean)}`;
  }
  if (input.path) {
    return `path:${fastHash(input.path.trim())}`;
  }
  return `meta:${input.kind}:${input.name.trim().toLowerCase()}:${input.sizeLabel ?? ""}`;
}

export async function listLibraryItems(): Promise<LibraryItem[]> {
  try {
    const db = await openDb();
    return await new Promise<LibraryItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result as LibraryItem[]) ?? [];
        items.sort((a, b) => (b.lastSeenAt || "").localeCompare(a.lastSeenAt || ""));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function upsertLibraryItem(
  draft: Omit<LibraryItem, "id" | "favorite" | "conversationIds" | "createdAt" | "lastSeenAt"> & {
    conversationId?: string;
    createdAt?: string;
    favorite?: boolean;
    /** Set true for explicit user uploads so a previously deleted file can be re-added. */
    ignoreDeletedTombstone?: boolean;
  }
): Promise<{ item: LibraryItem; isDuplicate: boolean }> {
  const id = computeLibraryFingerprint(draft);
  const deleted = getDeletedIds();
  if (deleted.has(id)) {
    if (draft.ignoreDeletedTombstone) {
      deleted.delete(id);
      saveDeletedIds(deleted);
    } else {
      return {
        item: {
          id,
          name: draft.name,
          kind: draft.kind,
          source: draft.source,
          sizeLabel: draft.sizeLabel,
          favorite: false,
          conversationIds: [],
          createdAt: draft.createdAt || new Date().toISOString(),
          lastSeenAt: draft.createdAt || new Date().toISOString(),
        },
        isDuplicate: true,
      };
    }
  }
  const now = draft.createdAt || new Date().toISOString();
  const fallbackItem: LibraryItem = {
    id,
    name: draft.name,
    kind: draft.kind,
    source: draft.source,
    sizeLabel: draft.sizeLabel,
    sizeBytes: draft.sizeBytes,
    dataUrl: draft.dataUrl,
    url: draft.url,
    textContent: draft.textContent,
    path: draft.path,
    mime: draft.mime,
    favorite: draft.favorite ?? false,
    conversationIds: draft.conversationId ? [draft.conversationId] : [],
    createdAt: now,
    lastSeenAt: now,
  };

  try {
    const db = await openDb();
    return await new Promise<{ item: LibraryItem; isDuplicate: boolean }>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as LibraryItem | undefined;
        if (existing) {
          const convSet = new Set(existing.conversationIds ?? []);
          let changed = false;
          if (draft.conversationId && !convSet.has(draft.conversationId)) {
            convSet.add(draft.conversationId);
            changed = true;
          }
          // Backfill preview payload if previously missing
          const nextDataUrl = existing.dataUrl || draft.dataUrl;
          const nextText = existing.textContent || draft.textContent;
          const nextUrl = existing.url || draft.url;
          const nextPath = existing.path || draft.path;
          if (
            nextDataUrl !== existing.dataUrl ||
            nextText !== existing.textContent ||
            nextUrl !== existing.url ||
            nextPath !== existing.path
          ) {
            changed = true;
          }
          const updated: LibraryItem = {
            ...existing,
            dataUrl: nextDataUrl,
            textContent: nextText,
            url: nextUrl,
            path: nextPath,
            conversationIds: Array.from(convSet),
            lastSeenAt: changed ? now : existing.lastSeenAt,
          };
          if (changed) store.put(updated);
          resolve({ item: updated, isDuplicate: true });
        } else {
          store.put(fallbackItem);
          resolve({ item: fallbackItem, isDuplicate: false });
        }
      };
      getReq.onerror = () => reject(getReq.error);
    });
  } catch {
    return { item: fallbackItem, isDuplicate: false };
  }
}

export async function toggleLibraryFavorite(id: string): Promise<boolean> {
  try {
    const db = await openDb();
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        const existing = req.result as LibraryItem | undefined;
        if (!existing) {
          resolve(false);
          return;
        }
        const next = !existing.favorite;
        store.put({ ...existing, favorite: next });
        resolve(next);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return false;
  }
}

export async function deleteLibraryItem(id: string): Promise<void> {
  const deleted = getDeletedIds();
  deleted.add(id);
  saveDeletedIds(deleted);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const req = tx.objectStore(STORE_NAME).delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

/**
 * Duplicate-safe bulk indexer: scans all conversations for attached files,
 * pasted images, and AI-created media, inserting only unique entries.
 */
export async function syncConversationsToLibrary(conversations: Conversation[]): Promise<number> {
  let addedCount = 0;
  for (const conv of conversations) {
    if (conv.deleted) continue;
    for (const msg of conv.messages) {
      const createdAt = msg.created_at || conv.updated_at || new Date().toISOString();
      const source: LibrarySource = msg.role === "assistant" ? "created" : "attached";

      if (Array.isArray(msg.files)) {
        for (const f of msg.files as MessageFileAttachment[]) {
          const { isDuplicate } = await upsertLibraryItem({
            name: f.name,
            kind: f.kind || classifyLibraryKind(f.name),
            source,
            sizeLabel: f.sizeLabel || "",
            dataUrl: f.dataUrl,
            textContent: f.textContent,
            path: f.path,
            conversationId: conv.id,
            createdAt,
          });
          if (!isDuplicate) addedCount++;
        }
      }

      if (Array.isArray(msg.images)) {
        for (let idx = 0; idx < msg.images.length; idx++) {
          const dataUrl = msg.images[idx];
          if (!dataUrl) continue;
          const approxBytes = Math.round((dataUrl.length * 3) / 4);
          const { isDuplicate } = await upsertLibraryItem({
            name: `image-${msg.id.slice(0, 6)}-${idx + 1}.png`,
            kind: "image",
            source,
            sizeLabel: formatBytes(approxBytes),
            sizeBytes: approxBytes,
            dataUrl,
            mime: "image/png",
            conversationId: conv.id,
            createdAt,
          });
          if (!isDuplicate) addedCount++;
        }
      }

      if (Array.isArray(msg.media)) {
        for (let idx = 0; idx < msg.media.length; idx++) {
          const m = msg.media[idx];
          if (!m?.url) continue;
          const ext = m.kind === "video" ? "mp4" : m.kind === "audio" ? "mp3" : "png";
          const fallbackName = m.filename || `${m.kind}-${msg.id.slice(0, 6)}-${idx + 1}.${ext}`;
          const { isDuplicate } = await upsertLibraryItem({
            name: fallbackName,
            kind: m.kind,
            source: "created",
            sizeLabel: m.url.startsWith("data:") ? formatBytes(Math.round((m.url.length * 3) / 4)) : "Media",
            url: m.url.startsWith("data:") ? undefined : m.url,
            dataUrl: m.url.startsWith("data:") ? m.url : undefined,
            conversationId: conv.id,
            createdAt,
          });
          if (!isDuplicate) addedCount++;
        }
      }
    }
  }
  return addedCount;
}
