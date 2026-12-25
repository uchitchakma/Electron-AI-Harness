import React, { useState } from "react";
import { ArrowRight, Building2, Play, Plus, Trash2, Users, X } from "lucide-react";
import { relativeTime, sendTurn, uid } from "../bridge";
import {
  TEAM_PRESETS,
  type AgentMode,
  type Message,
  type ModelProfile,
  type TeamGroup,
  type TeamMember,
  type TeamMessage,
} from "../types";

interface TeamViewProps {
  orgName: string;
  teams: TeamGroup[];
  messages: TeamMessage[];
  activeModel: ModelProfile;
  workspacePath: string;
  mode: AgentMode;
  onOrgNameChange: (name: string) => void;
  onUpdateTeams: (updater: (prev: TeamGroup[]) => TeamGroup[]) => void;
  onAddMessage: (msg: TeamMessage) => void;
  onClearMessages: () => void;
}

export const TeamView: React.FC<TeamViewProps> = ({
  orgName,
  teams,
  messages,
  activeModel,
  workspacePath,
  mode,
  onOrgNameChange,
  onUpdateTeams,
  onAddMessage,
  onClearMessages,
}) => {
  const [activeTeamId, setActiveTeamId] = useState<string>(teams[0]?.id ?? "");
  const [creatingAgent, setCreatingAgent] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [goal, setGoal] = useState("");
  const [topic, setTopic] = useState("");
  const [running, setRunning] = useState(false);

  const activeTeam = teams.find((t) => t.id === activeTeamId) ?? teams[0];
  const members = activeTeam?.members ?? [];

  const handleAddPresetTeam = (presetId: string) => {
    const preset = TEAM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const newId = uid();
    const clonedMembers: TeamMember[] = preset.members.map((m) => ({
      ...m,
      id: `${newId}-${m.id}`,
      connectedTo: m.connectedTo.map((cid) => `${newId}-${cid}`),
    }));
    const newTeam: TeamGroup = {
      id: newId,
      name: preset.name,
      preset: preset.id,
      members: clonedMembers,
      connectedTeams: teams[0] ? [teams[0].id] : [],
    };
    onUpdateTeams((prev) => [...prev, newTeam]);
    setActiveTeamId(newId);
  };

  const handleToggleTeamLink = (targetTeamId: string) => {
    if (!activeTeam || targetTeamId === activeTeam.id) return;
    onUpdateTeams((prev) =>
      prev.map((t) => {
        if (t.id !== activeTeam.id) return t;
        const exists = t.connectedTeams.includes(targetTeamId);
        return {
          ...t,
          connectedTeams: exists
            ? t.connectedTeams.filter((x) => x !== targetTeamId)
            : [...t.connectedTeams, targetTeamId],
        };
      })
    );
  };

  const handleCreateAgent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !name.trim() || !role.trim()) return;
    const newAgent: TeamMember = {
      id: uid(),
      name: name.trim(),
      role: role.trim(),
      goal: goal.trim() || `Act as ${role.trim()} and coordinate with teammates.`,
      enabled: true,
      connectedTo: members[0] ? [members[0].id] : [],
    };
    onUpdateTeams((prev) =>
      prev.map((t) =>
        t.id === activeTeam.id ? { ...t, members: [...t.members, newAgent] } : t
      )
    );
    setName("");
    setRole("");
    setGoal("");
    setCreatingAgent(false);
  };

  const handleToggleMember = (memberId: string) => {
    if (!activeTeam) return;
    onUpdateTeams((prev) =>
      prev.map((t) =>
        t.id === activeTeam.id
          ? {
              ...t,
              members: t.members.map((m) =>
                m.id === memberId ? { ...m, enabled: !m.enabled } : m
              ),
            }
          : t
      )
    );
  };

  const handleDeleteMember = (memberId: string) => {
    if (!activeTeam) return;
    onUpdateTeams((prev) =>
      prev.map((t) =>
        t.id === activeTeam.id
          ? { ...t, members: t.members.filter((m) => m.id !== memberId) }
          : t
      )
    );
  };

  const handleRunRound = async (e: React.FormEvent) => {
    e.preventDefault();
    const goalText = topic.trim();
    const active = members.filter((m) => m.enabled);
    if (!activeTeam || !goalText || active.length === 0 || running) return;

    setRunning(true);
    const linkedNames = activeTeam.connectedTeams
      .map((id) => teams.find((t) => t.id === id)?.name)
      .filter(Boolean)
      .join(", ");
    const transcript: string[] = [
      `ORG: ${orgName} | TEAM: ${activeTeam.name}${linkedNames ? ` (connected to: ${linkedNames})` : ""}`,
      `USER GOAL: ${goalText}`,
    ];
    onAddMessage({
      id: uid(),
      memberId: "user",
      memberName: "You",
      memberRole: orgName,
      content: `[${activeTeam.name}] ${goalText}`,
      created_at: new Date().toISOString(),
    });
    setTopic("");

    try {
      for (const member of active) {
        const promptText = [
          `You are ${member.name}, the ${member.role} on the ${activeTeam.name} team at ${orgName}.`,
          `Your responsibility: ${member.goal}`,
          "Reply concisely in 1-2 sentences with your next action.",
          transcript.slice(-6).join("\n"),
        ].join("\n\n");

        const history: Message[] = [
          { id: uid(), role: "user", content: promptText, created_at: new Date().toISOString() },
        ];
        const reply = await sendTurn({ model: activeModel, workspacePath, history, mode });
        const clean = reply.content.trim() || "(no update)";
        transcript.push(`${member.name} (${member.role}): ${clean}`);
        onAddMessage({
          id: uid(),
          memberId: member.id,
          memberName: member.name,
          memberRole: `${activeTeam.name} · ${member.role}`,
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
        {/* Organization Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-card text-accent">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <input
                value={orgName}
                onChange={(e) => onOrgNameChange(e.target.value)}
                aria-label="Organization name"
                className="bg-transparent text-xl font-semibold text-ink-strong focus:outline-none"
              />
              <p className="text-xs text-ink-muted">
                Organization &bull; {teams.length} connected teams &bull; Runs live rounds (24×7 scheduling via Tauri)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {TEAM_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleAddPresetTeam(p.id)}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-2.5 py-1 text-[11px] font-medium text-ink transition hover:border-accent hover:text-ink-strong"
              >
                <Plus className="h-3 w-3" />
                {p.name}
              </button>
            ))}
          </div>
        </div>

        {/* Team Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3">
          {teams.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTeamId(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                t.id === activeTeam?.id
                  ? "bg-accent text-accent-fg shadow-sm"
                  : "border border-line bg-card text-ink hover:text-ink-strong"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              {t.name}
              <span className="opacity-75">({t.members.length})</span>
            </button>
          ))}
        </div>

        {/* Active Team Controls & Cross-Team Connections */}
        {activeTeam && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                <span>Connected teams:</span>
                {teams
                  .filter((t) => t.id !== activeTeam.id)
                  .map((t) => {
                    const linked = activeTeam.connectedTeams.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleToggleTeamLink(t.id)}
                        className={`rounded-full border px-2.5 py-0.5 transition ${
                          linked
                            ? "border-accent bg-accent-soft font-medium text-ink-strong"
                            : "border-line bg-canvas text-ink-subtle hover:text-ink-strong"
                        }`}
                      >
                        {linked ? "✓ " : "+ "}
                        {t.name}
                      </button>
                    );
                  })}
              </div>
              <button
                type="button"
                onClick={() => setCreatingAgent((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg transition hover:opacity-90"
              >
                {creatingAgent ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {creatingAgent ? "Cancel" : "Add agent"}
              </button>
            </div>

            {creatingAgent && (
              <form
                onSubmit={handleCreateAgent}
                className="space-y-3 rounded-xl border border-line bg-card/85 p-4 shadow-sm"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Agent name (e.g. Devon)"
                    className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
                    required
                  />
                  <input
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="Role (e.g. Backend Dev)"
                    className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
                    required
                  />
                </div>
                <textarea
                  rows={2}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="Responsibilities / goal"
                  className="w-full resize-none rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg"
                  >
                    Add to {activeTeam.name}
                  </button>
                </div>
              </form>
            )}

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
                          onClick={() => handleToggleMember(m.id)}
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            m.enabled ? "bg-accent-soft text-accent" : "bg-line/70 text-ink-muted"
                          }`}
                        >
                          {m.enabled ? "Active" : "Paused"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMember(m.id)}
                          className="rounded p-1 text-ink-subtle hover:bg-hover hover:text-red-600"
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
          </div>
        )}

        {/* Shared Org / Team Huddle */}
        <section className="rounded-2xl border border-line bg-card/75 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink-strong">
                {activeTeam ? `${activeTeam.name} Huddle` : "Team Huddle"}
              </h2>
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
              placeholder={`Give ${activeTeam?.name ?? "your team"} a goal…`}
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
                No messages yet. Start a huddle above to watch your org collaborate!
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
