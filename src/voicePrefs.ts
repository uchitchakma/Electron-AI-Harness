export interface VoicePrefs {
  voiceName: string; // "" = system default
  micDeviceId: string; // "default" = system default
  lang: string; // e.g. "en-US"
  volume: number; // 0..100
}

const STORAGE_VOICE_PREFS = "eai_harness_voice_prefs_v1";

export const DEFAULT_VOICE_PREFS: VoicePrefs = {
  voiceName: "",
  micDeviceId: "default",
  lang: "en-US",
  volume: 100,
};

export function loadVoicePrefs(): VoicePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_VOICE_PREFS);
    if (!raw) return DEFAULT_VOICE_PREFS;
    return { ...DEFAULT_VOICE_PREFS, ...(JSON.parse(raw) as Partial<VoicePrefs>) };
  } catch {
    return DEFAULT_VOICE_PREFS;
  }
}

export function saveVoicePrefs(prefs: VoicePrefs): void {
  try {
    localStorage.setItem(STORAGE_VOICE_PREFS, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function speakPreview(text: string, prefs: VoicePrefs): boolean {
  try {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = prefs.lang || "en-US";
    utter.volume = Math.max(0, Math.min(1, prefs.volume / 100));
    if (prefs.voiceName) {
      const match = window.speechSynthesis.getVoices().find((v) => v.name === prefs.voiceName);
      if (match) utter.voice = match;
    }
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}
