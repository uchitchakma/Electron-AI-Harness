export interface ShortcutDef {
  id: string;
  label: string;
  category: "Navigation" | "Conversation" | "Layout Controls";
  combo: string; // normalized using "Mod" (Cmd on macOS, Ctrl on Windows/Linux), e.g. "Mod+K", "Mod+Shift+B"
}

const STORAGE_SHORTCUTS = "eai_harness_shortcuts_v1";

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /mac|iphone|ipad|ipod/i.test(`${navigator.platform} ${navigator.userAgent}`);
}

export const DEFAULT_SHORTCUTS: ShortcutDef[] = [
  // Navigation
  { id: "global_search", label: "Open Conversation Picker", category: "Navigation", combo: "Mod+K" },
  { id: "new_conversation", label: "New Conversation", category: "Navigation", combo: "Mod+N" },
  { id: "open_automations", label: "Open Automations", category: "Navigation", combo: "Mod+Shift+A" },
  { id: "open_settings", label: "Open Settings", category: "Navigation", combo: "Mod+," },
  { id: "open_shortcuts", label: "Open Keyboard Shortcuts", category: "Navigation", combo: "Mod+/" },
  // Conversation
  { id: "focus_input", label: "Focus Input", category: "Conversation", combo: "Mod+L" },
  { id: "find_in_chat", label: "Find in Conversation", category: "Conversation", combo: "Mod+F" },
  { id: "cancel_generation", label: "Cancel Generation", category: "Conversation", combo: "Escape" },
  { id: "toggle_voice", label: "Toggle Voice Recording", category: "Conversation", combo: "Mod+Shift+M" },
  // Layout Controls
  { id: "toggle_sidebar", label: "Toggle Sidebar", category: "Layout Controls", combo: "Mod+B" },
  { id: "toggle_right_panel", label: "Toggle Side Panel", category: "Layout Controls", combo: "Mod+Shift+B" },
  { id: "toggle_terminal", label: "Toggle Terminal", category: "Layout Controls", combo: "Mod+J" },
  { id: "zoom_in", label: "Zoom In", category: "Layout Controls", combo: "Mod+=" },
  { id: "zoom_out", label: "Zoom Out", category: "Layout Controls", combo: "Mod+-" },
  { id: "zoom_reset", label: "Reset Zoom", category: "Layout Controls", combo: "Mod+0" },
];

export function loadShortcuts(): ShortcutDef[] {
  try {
    const raw = localStorage.getItem(STORAGE_SHORTCUTS);
    if (!raw) return DEFAULT_SHORTCUTS;
    const saved = JSON.parse(raw) as Record<string, string>;
    return DEFAULT_SHORTCUTS.map((def) => ({
      ...def,
      combo: typeof saved[def.id] === "string" ? saved[def.id] : def.combo,
    }));
  } catch {
    return DEFAULT_SHORTCUTS;
  }
}

export function saveShortcuts(items: ShortcutDef[]): void {
  try {
    const map: Record<string, string> = {};
    for (const item of items) map[item.id] = item.combo;
    localStorage.setItem(STORAGE_SHORTCUTS, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function formatShortcutCombo(combo: string, mac = isMacPlatform()): string {
  if (!combo) return "Unset";
  return combo
    .split("+")
    .map((part) => {
      if (part === "Mod") return mac ? "⌘" : "Ctrl";
      if (part === "Shift") return mac ? "⇧" : "Shift";
      if (part === "Alt") return mac ? "⌥" : "Alt";
      if (part === "Ctrl") return mac ? "⌃" : "Ctrl";
      if (part === "Escape") return "Esc";
      return part.length === 1 ? part.toUpperCase() : part;
    })
    .join(" + ");
}

export function eventToCombo(e: KeyboardEvent): string | null {
  const key = e.key;
  if (["Meta", "Control", "Shift", "Alt"].includes(key)) return null;
  const parts: string[] = [];
  if (isMacPlatform() ? e.metaKey : e.ctrlKey) parts.push("Mod");
  if (isMacPlatform() && e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  const normalizedKey =
    key === " " ? "Space" : key.length === 1 ? key.toUpperCase() : key;
  parts.push(normalizedKey);
  return parts.join("+");
}

export function matchesShortcut(e: KeyboardEvent, combo: string): boolean {
  if (!combo) return false;
  const parts = combo.split("+");
  const key = parts[parts.length - 1];
  const wantMod = parts.includes("Mod");
  const wantShift = parts.includes("Shift");
  const wantAlt = parts.includes("Alt");
  const wantCtrl = parts.includes("Ctrl");

  const mac = isMacPlatform();
  const hasMod = mac ? e.metaKey : e.ctrlKey;
  if (hasMod !== wantMod) return false;
  if (e.shiftKey !== wantShift) return false;
  if (e.altKey !== wantAlt) return false;
  if (mac && e.ctrlKey !== wantCtrl) return false;

  const pressed = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  const target = key.length === 1 ? key.toUpperCase() : key;
  return pressed === target;
}
