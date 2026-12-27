import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  Laptop,
  ShieldCheck,
  Smartphone,
  Terminal,
  Wifi,
  X,
} from "lucide-react";
import { ElectronLogo } from "./ElectronLogo";

export type PlatformOs = "macos" | "windows" | "linux" | "android" | "ios";

function detectOs(): PlatformOs {
  if (typeof navigator === "undefined") return "macos";
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  if (/android/.test(ua)) return "android";
  if (/win/.test(ua)) return "windows";
  if (/linux/.test(ua)) return "linux";
  return "macos";
}

interface OsGuide {
  id: PlatformOs;
  label: string;
  kind: "desktop" | "mobile";
  headline: string;
  summary: string;
  steps: Array<{
    title: string;
    detail: string;
    required: boolean;
    actionLabel?: string;
    actionHref?: string;
    command?: string;
  }>;
}

const OS_GUIDES: OsGuide[] = [
  {
    id: "macos",
    label: "macOS",
    kind: "desktop",
    headline: "macOS Permissions & Setup",
    summary: "Workspace files and Terminal work right away. Enable Full Disk Access only if you want the agent to inspect folders outside your project.",
    steps: [
      {
        title: "First launch (unsigned indie build)",
        detail: "Right-click Electron AI Harness.app → Open → Open once, or clear quarantine with Terminal.",
        required: true,
        command: 'xattr -cr "/Applications/Electron AI Harness.app"',
      },
      {
        title: "Full Disk Access (optional)",
        detail: "Only needed to read Desktop, Documents, or Downloads outside your selected workspace.",
        required: false,
        actionLabel: "Open Full Disk Access",
        actionHref: "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles",
      },
      {
        title: "Local inference runtime",
        detail: "Electron-300M Q8_0 is bundled inside the app. Make sure llama.cpp is installed for local runs.",
        required: false,
        command: "brew install llama.cpp",
      },
    ],
  },
  {
    id: "windows",
    label: "Windows",
    kind: "desktop",
    headline: "Windows 10 / 11 Permissions",
    summary: "File tools and PowerShell run inside your user account with no Administrator elevation required.",
    steps: [
      {
        title: "Windows SmartScreen prompt",
        detail: "Unsigned indie installers show a one-time notice. Click More info → Run anyway.",
        required: true,
      },
      {
        title: "Local Network Firewall (optional)",
        detail: "If connecting to Ollama, LM Studio, or llama-server on localhost/LAN, allow Private Networks.",
        required: false,
      },
      {
        title: "Controlled Folder Access (optional)",
        detail: "If Windows Security blocks edits in Documents/Desktop, allow Electron AI Harness in Ransomware Protection.",
        required: false,
      },
    ],
  },
  {
    id: "linux",
    label: "Linux / Ubuntu",
    kind: "desktop",
    headline: "Linux & Ubuntu Setup",
    summary: "Runs natively with standard user permissions — no sudo required for workspace coding or browser tools.",
    steps: [
      {
        title: "Make AppImage executable",
        detail: "After downloading the .AppImage, mark it executable before launching.",
        required: true,
        command: "chmod +x Electron-AI-Harness_*.AppImage",
      },
      {
        title: "WebKit runtime (if missing)",
        detail: "On fresh Ubuntu/Debian installs, ensure WebKitGTK is installed for the native window.",
        required: false,
        command: "sudo apt install -y libwebkit2gtk-4.1-0",
      },
      {
        title: "Workspace file permissions",
        detail: "Keep your projects under ~/Projects or your home directory so file tools never need root.",
        required: false,
      },
    ],
  },
  {
    id: "android",
    label: "Android",
    kind: "mobile",
    headline: "Android Permissions",
    summary: "On mobile, connect cloud providers (Gemini, Groq, OpenRouter) or your desktop llama-server over Wi-Fi.",
    steps: [
      {
        title: "Files & Storage access (optional)",
        detail: "Allow access to selected project folders when attaching screenshots or reading local files.",
        required: false,
      },
      {
        title: "Local Network access",
        detail: "Keep Android and your computer on the same Wi-Fi to reach your local Ollama or llama-server URL.",
        required: false,
      },
      {
        title: "Notifications (optional)",
        detail: "Allow notifications to get alerts when long background tasks finish.",
        required: false,
      },
    ],
  },
  {
    id: "ios",
    label: "iOS / iPadOS",
    kind: "mobile",
    headline: "iOS & iPadOS Permissions",
    summary: "iOS sandboxes background shells, so pair with a cloud API provider or your Mac/PC over LAN.",
    steps: [
      {
        title: "Local Network permission",
        detail: "Tap Allow when prompted so the app can reach Ollama, LM Studio, or llama-server on your home Wi-Fi.",
        required: false,
      },
      {
        title: "Photos & Files access (optional)",
        detail: "Allow selected photos/files so you can attach UI screenshots or project documents to chat.",
        required: false,
      },
      {
        title: "Cloud provider setup",
        detail: "Open Settings → Providers to connect Gemini, Groq, OpenRouter, or OpenAI for instant mobile replies.",
        required: false,
      },
    ],
  },
];

export const OnboardingModal: React.FC<{
  open: boolean;
  onComplete: () => void;
  onOpenPermissions?: () => void;
}> = ({ open, onComplete, onOpenPermissions }) => {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [selectedOs, setSelectedOs] = useState<PlatformOs>(() => detectOs());
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  if (!open) return null;

  const detected = detectOs();
  const guide = OS_GUIDES.find((g) => g.id === selectedOs) ?? OS_GUIDES[0];

  const handleCopy = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3 backdrop-blur-[3px] sm:p-5"
      onClick={onComplete}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-canvas shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line bg-sidebar/70 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <ElectronLogo className="h-7 w-7 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-ink-strong">Electron AI Harness Setup</div>
              <div className="text-[11px] text-ink-muted">
                Step {step + 1} of 3 · {guide.label}
                {selectedOs === detected ? " (detected)" : ""}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onComplete}
            className="rounded-full border border-line bg-card p-1.5 text-ink-muted transition hover:text-ink-strong"
            aria-label="Close setup guide"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Stepper bar */}
        <div className="grid grid-cols-3 gap-1.5 px-5 pt-3">
          {["Welcome", "OS Permissions", "Ready"].map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx as 0 | 1 | 2)}
              className="flex flex-col gap-1 text-left"
            >
              <div
                className={`h-1 w-full rounded-full transition-colors ${
                  idx <= step ? "bg-accent" : "bg-line"
                }`}
              />
              <span
                className={`text-[10px] font-medium ${
                  idx === step ? "text-ink-strong" : "text-ink-subtle"
                }`}
              >
                {label}
              </span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {step === 0 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-ink-strong">
                  One Harness across every device
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Choose your platform below to review the exact permissions and setup steps for local files, terminal, browser automation, and offline models.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {OS_GUIDES.map((item) => {
                  const active = item.id === selectedOs;
                  const Icon = item.kind === "mobile" ? Smartphone : Laptop;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedOs(item.id)}
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
                        active
                          ? "border-accent bg-accent-soft text-ink-strong"
                          : "border-line bg-card/70 text-ink hover:bg-card"
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? "text-accent" : "text-ink-muted"}`} />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold">{item.label}</div>
                        <div className="truncate text-[10px] text-ink-subtle">
                          {item.id === detected ? "Detected" : item.kind}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-ink-strong">{guide.headline}</h2>
                  <p className="mt-0.5 text-xs text-ink-muted">{guide.summary}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {OS_GUIDES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedOs(item.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                      item.id === selectedOs
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-line bg-card text-ink-muted hover:text-ink-strong"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="space-y-2.5 pt-1">
                {guide.steps.map((s, i) => (
                  <div
                    key={s.title}
                    className="rounded-xl border border-line bg-card/70 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sidebar text-[11px] font-semibold text-ink-strong">
                          {i + 1}
                        </span>
                        <span className="text-xs font-semibold text-ink-strong">{s.title}</span>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                          s.required
                            ? "bg-accent-soft text-accent"
                            : "border border-line bg-canvas text-ink-subtle"
                        }`}
                      >
                        {s.required ? "Recommended" : "Optional"}
                      </span>
                    </div>
                    <p className="mt-1.5 pl-7 text-xs leading-relaxed text-ink-muted">{s.detail}</p>
                    {s.command && (
                      <div className="mt-2 ml-7 flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-2.5 py-1.5">
                        <code className="min-w-0 truncate font-mono text-[11px] text-ink-strong">
                          {s.command}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopy(s.command!)}
                          className="shrink-0 rounded px-2 py-0.5 text-[10px] font-medium text-accent hover:bg-hover"
                        >
                          {copiedCmd === s.command ? "Copied" : "Copy"}
                        </button>
                      </div>
                    )}
                    {s.actionHref && s.actionLabel && (
                      <div className="mt-2 pl-7">
                        <a
                          href={s.actionHref}
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-strong transition hover:border-accent hover:text-accent"
                        >
                          <span>{s.actionLabel}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-ink-strong">You're ready to build</h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  All tool permissions are live-enforced and can be toggled anytime inside{" "}
                  <strong className="text-ink-strong">Settings → Permissions</strong>.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  { icon: FolderOpen, title: "Workspace Files", desc: "Read, search, write, and diff files inside your project." },
                  { icon: Terminal, title: "Shell & Background Tasks", desc: "Run builds, tests, dev servers, and SSH commands." },
                  { icon: Wifi, title: "Web & Playwright Browser", desc: "Search live docs, browse pages, and capture screenshots." },
                  { icon: ShieldCheck, title: "Built-in Guardrails", desc: "Destructive commands are blocked or flagged automatically." },
                ].map((c) => {
                  const Icon = c.icon;
                  return (
                    <div key={c.title} className="flex items-start gap-2.5 rounded-xl border border-line bg-card/70 p-3">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                      <div>
                        <div className="text-xs font-semibold text-ink-strong">{c.title}</div>
                        <div className="text-[11px] text-ink-muted">{c.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {onOpenPermissions && (
                <button
                  type="button"
                  onClick={() => {
                    onComplete();
                    onOpenPermissions();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Review granular tool permissions in Settings
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-line bg-sidebar/50 px-5 py-3">
          <button
            type="button"
            onClick={() => (step === 0 ? onComplete() : setStep((s) => (s - 1) as 0 | 1 | 2))}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-hover hover:text-ink-strong"
          >
            {step === 0 ? "Skip" : "Back"}
          </button>
          <button
            type="button"
            onClick={() => (step === 2 ? onComplete() : setStep((s) => (s + 1) as 0 | 1 | 2))}
            className="inline-flex items-center gap-1 rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-accent-fg shadow-sm transition hover:opacity-90"
          >
            <span>{step === 2 ? "Start Using Harness" : "Next"}</span>
            {step < 2 && <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
};
