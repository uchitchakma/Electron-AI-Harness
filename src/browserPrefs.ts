export interface BrowserPrefs {
  openLinksIn: "builtin" | "external";
  homepage: string;
  downloadDir: string;
  allowedUrls: string;
  deniedUrls: string;
}

const STORAGE_BROWSER_PREFS = "eai_harness_browser_prefs_v1";

export const DEFAULT_BROWSER_PREFS: BrowserPrefs = {
  openLinksIn: "builtin",
  homepage: "https://www.google.com",
  downloadDir: "~/Downloads",
  allowedUrls: "",
  deniedUrls: "",
};

export function loadBrowserPrefs(): BrowserPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_BROWSER_PREFS);
    if (!raw) return DEFAULT_BROWSER_PREFS;
    return { ...DEFAULT_BROWSER_PREFS, ...(JSON.parse(raw) as Partial<BrowserPrefs>) };
  } catch {
    return DEFAULT_BROWSER_PREFS;
  }
}

export function saveBrowserPrefs(prefs: BrowserPrefs): void {
  try {
    localStorage.setItem(STORAGE_BROWSER_PREFS, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}
