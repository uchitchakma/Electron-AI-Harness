export interface NotificationPrefs {
  enabled: boolean;
  sound: boolean;
  volume: number; // 0..100
}

const STORAGE_NOTIF_PREFS = "eai_harness_notif_prefs_v1";

export const DEFAULT_NOTIF_PREFS: NotificationPrefs = {
  enabled: true,
  sound: true,
  volume: 100,
};

export function loadNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_NOTIF_PREFS);
    if (!raw) return DEFAULT_NOTIF_PREFS;
    return { ...DEFAULT_NOTIF_PREFS, ...(JSON.parse(raw) as Partial<NotificationPrefs>) };
  } catch {
    return DEFAULT_NOTIF_PREFS;
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  try {
    localStorage.setItem(STORAGE_NOTIF_PREFS, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function playNotifChime(volumePercent = 100): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const peak = Math.max(0.001, Math.min(1, volumePercent / 100) * 0.14);
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(peak, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
  } catch {
    // ignore audio errors
  }
}

export type NotifEvent = "reply" | "automation" | "approval" | "error" | "test";

export function sendHarnessNotification(
  event: NotifEvent,
  title: string,
  body: string
): boolean {
  const prefs = loadNotificationPrefs();
  if (event === "reply" && document.hasFocus()) return false;
  if (event !== "test" && !prefs.enabled && !prefs.sound) return false;

  if (prefs.sound || event === "test") {
    playNotifChime(prefs.volume);
  }
  if (prefs.enabled || event === "test") {
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification(title, { body: body.slice(0, 140) });
        return true;
      }
    } catch {
      // ignore notification errors
    }
  }
  return false;
}
