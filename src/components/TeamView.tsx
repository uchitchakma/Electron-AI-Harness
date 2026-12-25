import React, { useState } from "react";
import { ArrowRight, Play, Plus, Trash2, Users, X } from "lucide-react";
import { relativeTime, sendTurn, uid } from "../bridge";
import type { AgentMode, Message, ModelProfile, TeamMember, TeamMessage } from "../types";

interface TeamViewProps {
  members: TeamMember[];
  messages: TeamMessage[];
  activeModel: ModelProfile;
  workspacePath: string;
  mode: AgentMode;
  onAddMember: (member: TeamMember) => void;
  onToggleMember: (id: string) => void;
  onDeleteMember: (id: string) => void;
  onAddMessage: (msg: TeamMessage) => void;
  onClearMessages: () => void;
}

export const TeamView: React.FC<TeamViewProps> = ({
  members,
  messages,
  activeModel,
  workspacePath,
  mode,
  onAddMember,
  onToggleMember,
  onDeleteMember,
  onAddMessage,
  onClearMessages,
}) => {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [goal, setGoal] = useState("");
  const [selectedLinks, setSelectedLinks] = useState<string[]>(["ceo"]);
  const [topic, setTopic] = useState("");
  const [running, setRunning] = useState(false);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !role.trim()) return;
    onAddMember({
      id: uid(),
      name: name.trim(),
      role: role.trim(),
      goal: goal.trim() || `Act as ${role.trim()} and coordinate with connected teammates.`,
      enabled: true,
      connectedTo: selectedLinks.filter((id) => members.some((m) => m.id === id)),
    });
    setName("");
    setRole("");
    setGoal("");
    setCreating(false);
  };

  const toggleLink = (id: string) => {
    setSelectedLinks((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleRunRound = async (e: React.FormEvent) => {
    e.preventDefault();
    const goalText = topic.trim();
    const active = members.filter((m) => m.enabled);
    if (!goalText || active.length === 0 || running) return;

    setRunning(true);
    const transcript: string[] = [`USER GOAL: ${goalText}`];
    onAddMessage({
      id: uid(),
      memberId: "user",
      memberName: "You",
      memberRole: "Owner",
      content: goalText,
      created_at: new Date().toISOString(),
    });
    setTopic("");

    try {
      for (const member of active) {
        const promptText = [
          `You are ${member.name}, the ${member.role}.`,
          `Your responsibility: ${member.goal}`,
          "Read the team chat below and reply concisely in 1-2 sentences with your next action.",
          transcript.slice(-6).join("\n"),
        ].join("\n\n");

        const history: Message[] = [
          {
            id: uid(),
            role: "user",
            content: promptText,
            created_at: new Date().toISOString(),
          },
        ];

        const reply = await sendTurn({
          model: activeModel,
          workspacePath,
          history,
          mode,
        });
        const clean = reply.content.trim() || "(no update)";
        transcript.push(`${member.name} (${member.role}): ${clean}`);
        onAddMessage({
          id: uid(),
          memberId: member.id,
          memberName: member.name,
          memberRole: member.role,
          content: clean,
          created_at: new Date().toISOString(),
        });
      }
    } finally {
      setRunning(false);
    }
  };

  const memberById = new Map(members.map((m) => [m.id, m]));

  return (
    <div className="flex-1 overflow-y-auto px-8 py-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold text-ink-strong">
              <Users className="h-5 w-5 text-accent" />
              Team
            </h1>
            <p className="mt-1 text-xs text-ink-muted">
              Create connected agents (CEO, Finance Manager, Access Manager, etc.) that pass context
              to each other. Runs live rounds now; 24×7 background scheduling runs in Tauri desktop mode.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg transition hover:opacity-90"
          >
            {creating ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {creating ? "Cancel" : "Add agent"}
          </button>
        </div>

        {creating && (
          <form
            onSubmit={handleCreate}
            className="space-y-3 rounded-xl border border-line bg-card/85 p-4 shadow-sm"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ink-muted">Name</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Devon"
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  required
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ink-muted">Role</span>
                <input
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="QA Engineer"
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  required
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-ink-muted">Responsibilities / Goal</span>
              <textarea
                rows={2}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Review changes, run tests, and flag regressions to the CEO."
                className="w-full resize-none rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
              />
            </label>
            {members.length > 0 && (
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-ink-muted">Connected to</span>
                <div className="flex flex-wrap gap-1.5">
                  {members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleLink(m.id)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                        selectedLinks.includes(m.id)
                          ? "border-accent bg-accent-soft font-medium text-ink-strong"
                          : "border-line bg-canvas text-ink-muted hover:text-ink-strong"
                      }`}
                    >
                      {m.name} ({m.role})
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg transition hover:opacity-90"
              >
                Add to Team
              </button>
            </div>
          </form>
        )}

        {/* Team roster cards */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {members.map((m) => (
            <div
              key={m.id}
              className="flex flex-col justify-between rounded-xl border border-line bg-card/75 p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-ink-strong">{m.name}</div>
                    <div className="text-[11px] font-medium text-accent">{m.role}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleMember(m.id)}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
                        m.enabled
                          ? "bg-accent-soft text-accent"
                          : "bg-line/70 text-ink-muted"
                      }`}
                    >
                      {m.enabled ? "Active" : "Paused"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMember(m.id)}
                      className="rounded p-1 text-ink-subtle transition hover:bg-hover hover:text-red-600"
                      aria-label={`Remove ${m.name}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-ink-muted">{m.goal}</p>
              </div>
              {m.connectedTo.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-line/60 pt-2 text-[10px] text-ink-subtle">
                  <ArrowRight className="h-2.5 w-2.5" />
                  {m.connectedTo.map((id) => {
                    const target = memberById.get(id);
                    return target ? (
                      <span
                        key={id}
                        className="rounded-full border border-line bg-canvas px-1.5 py-0.5 text-ink-muted"
                      >
                        {target.role}
                      </span>
                    ) : null;
                  })}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Shared Team Chat / Huddle */}
        <section className="rounded-2xl border border-line bg-card/75 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink-strong">Team Huddle</h2>
              <p className="text-[11px] text-ink-muted">
                Send a goal — each active agent replies in turn using <strong>{activeModel.name}</strong>.
              </p>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClearMessages}
                className="text-[11px] text-ink-subtle hover:text-ink-strong"
              >
                Clear log
              </button>
            )}
          </div>

          <form onSubmit={handleRunRound} className="mb-4 flex gap-2">
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Plan this week's Electron-300M release and check cloud budget"
              className="flex-1 rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={running || !topic.trim() || members.every((m) => !m.enabled)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-medium text-accent-fg transition hover:opacity-90 disabled:opacity-45"
            >
              <Play className="h-3.5 w-3.5" />
              {running ? "Running…" : "Run round"}
            </button>
          </form>

          <div className="max-h-72 space-y-2 overflow-y-auto">
            {messages.length === 0 ? (
              <p className="py-4 text-center text-xs text-ink-subtle">
                No team messages yet. Start a huddle above to watch your agents coordinate!
              </p>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-line/70 bg-canvas px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink-strong">
                      {m.memberName}{" "}
                      <span className="font-normal text-accent">({m.memberRole})</span>
                    </span>
                    <span className="text-[10px] text-ink-subtle">{relativeTime(m.created_at)}</span>
                  </div>
                  <p className="mt-1 leading-relaxed text-ink">{m.content}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
