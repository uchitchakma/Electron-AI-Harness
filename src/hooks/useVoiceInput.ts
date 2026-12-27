import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [index: number]: { transcript: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as SpeechRecognitionCtor | null;
}

export interface UseVoiceInputOptions {
  /** Called whenever a finalized phrase is recognized */
  onFinalText: (text: string) => void;
  lang?: string;
}

export function useVoiceInput({ onFinalText, lang = "en-US" }: UseVoiceInputOptions) {
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levels, setLevels] = useState<number[]>([0.18, 0.25, 0.2, 0.22, 0.16]);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const onFinalRef = useRef(onFinalText);

  useEffect(() => {
    onFinalRef.current = onFinalText;
  }, [onFinalText]);

  const supported = getSpeechRecognitionCtor() !== null;

  const cleanupMedia = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setLevels([0.18, 0.25, 0.2, 0.22, 0.16]);
  }, []);

  const stop = useCallback(() => {
    activeRef.current = false;
    setListening(false);
    setInterimText("");
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // already stopped
      }
    }
    cleanupMedia();
  }, [cleanupMedia]);

  const startMeter = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!activeRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.72;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!activeRef.current) return;
        analyser.getByteFrequencyData(data);
        const buckets = [1, 3, 6, 10, 14].map((idx) => {
          const v = (data[idx] ?? 0) / 255;
          return Math.max(0.16, Math.min(1, v * 1.35 + 0.12));
        });
        setLevels(buckets);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Fallback: gentle pulsing animation if AudioContext meter is blocked
      const tick = () => {
        if (!activeRef.current) return;
        const t = performance.now() / 180;
        setLevels([
          0.25 + 0.35 * Math.abs(Math.sin(t)),
          0.3 + 0.45 * Math.abs(Math.sin(t + 0.8)),
          0.35 + 0.5 * Math.abs(Math.sin(t + 1.6)),
          0.28 + 0.42 * Math.abs(Math.sin(t + 2.4)),
          0.2 + 0.3 * Math.abs(Math.sin(t + 3.2)),
        ]);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    }
  }, []);

  const start = useCallback(() => {
    setError(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError("Voice input isn't supported in this browser. Try Chrome, Edge, or Safari.");
      return;
    }

    stop();
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = lang;

    rec.onresult = (ev) => {
      let interim = "";
      let finalChunk = "";
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const res = ev.results[i];
        const transcript = res[0]?.transcript ?? "";
        if (res.isFinal) {
          finalChunk += transcript;
        } else {
          interim += transcript;
        }
      }
      if (finalChunk.trim()) {
        onFinalRef.current(finalChunk.trim());
      }
      setInterimText(interim.trim());
    };

    rec.onerror = (ev) => {
      if (ev.error === "no-speech" || ev.error === "aborted") return;
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        setError("Microphone permission denied — allow mic access in your browser or OS settings.");
        stop();
        return;
      }
      if (ev.error === "audio-capture") {
        setError("No microphone detected.");
        stop();
        return;
      }
      setError(`Voice error: ${ev.error}`);
      stop();
    };

    rec.onend = () => {
      if (activeRef.current) {
        // Auto-restart continuous dictation when browser ends silence segment
        try {
          rec.start();
          return;
        } catch {
          // fall through to clean stop
        }
      }
      activeRef.current = false;
      setListening(false);
      setInterimText("");
      cleanupMedia();
    };

    try {
      activeRef.current = true;
      setElapsedSec(0);
      setListening(true);
      recognitionRef.current = rec;
      rec.start();
      timerRef.current = window.setInterval(() => {
        setElapsedSec((s) => s + 1);
      }, 1000);
      void startMeter();
    } catch {
      setError("Could not start microphone.");
      stop();
    }
  }, [cleanupMedia, lang, startMeter, stop]);

  const toggle = useCallback(() => {
    if (activeRef.current) {
      stop();
    } else {
      start();
    }
  }, [start, stop]);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      const rec = recognitionRef.current;
      if (rec) {
        rec.onend = null;
        try {
          rec.abort();
        } catch {
          // ignore
        }
      }
      cleanupMedia();
    };
  }, [cleanupMedia]);

  return {
    supported,
    listening,
    interimText,
    error,
    elapsedSec,
    levels,
    start,
    stop,
    toggle,
    clearError: () => setError(null),
  };
}
