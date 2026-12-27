export interface UsageEvent {
  id: string;
  ts: number; // unix ms
  date: string; // local YYYY-MM-DD
  modelId: string;
  modelName: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

const STORAGE_USAGE = "eai_harness_usage_v1";

function toDateKey(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function loadUsageEvents(): UsageEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_USAGE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UsageEvent[]) : [];
  } catch {
    return [];
  }
}

export function recordUsageEvent(input: {
  modelId: string;
  modelName: string;
  inputTokens: number;
  outputTokens: number;
}): void {
  try {
    const ts = Date.now();
    const inTok = Math.max(0, Math.round(input.inputTokens));
    const outTok = Math.max(0, Math.round(input.outputTokens));
    const evt: UsageEvent = {
      id: `u_${ts.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      ts,
      date: toDateKey(ts),
      modelId: input.modelId,
      modelName: input.modelName,
      inputTokens: inTok,
      outputTokens: outTok,
      totalTokens: inTok + outTok,
    };
    const next = [evt, ...loadUsageEvents()].slice(0, 2000);
    localStorage.setItem(STORAGE_USAGE, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function clearUsageEvents(): void {
  try {
    localStorage.removeItem(STORAGE_USAGE);
  } catch {
    // ignore
  }
}

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}
