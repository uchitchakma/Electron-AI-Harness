import React, { useState } from "react";
import { ArrowRight, Building2, ChevronDown, Play, Plus, Trash2, UserCheck, Users, X } from "lucide-react";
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
  const [mainAgentKey, setMainAgentKey] = useState<string>(() => {
    const first = teams[0]?.members[0];
    return first ? `${teams[0].id}::${first.id}` : "";
  });
  const [showPresetPicker, setShowPresetPicker] = useState(false);
  const [creatingAgent, setCreatingAgent] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [goal, setGoal] = useState("");
  const [topic, setTopic] = useState("");
  const [running, setRunning] = useState(false);

  const allAgents = teams.flatMap((t) =>
    t.members.map((m) => ({ key: `${t.id}::${m.id}`, team: t, member: m }))
  );
  const mainEntry = allAgents.find((a) => a.key === mainAgentKey) ?? allAgents[0];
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
    setShowPresetPicker(false);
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
    // Always let Main Contact Agent respond first if part of this team
    const ordered = mainEntry && mainEntry.team.id === activeTeam.id
      ? [mainEntry.member, ...active.filter((m) => m.id !== mainEntry.member.id)]
      : active;

    const transcript: string[] = [
      `ORG: ${orgName} | MAIN AGENT: ${mainEntry ? `${mainEntry.member.name} (${mainEntry.member.role})` : "Team"} | TEAM: ${activeTeam.name}`,
      `USER: ${goalText}`,
    ];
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
      for (const member of ordered) {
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

  return (
    <div className="flex-1 overflow-y-auto px-8 py-7">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Step 1: Organization + Main Contact Agent */}
        <section className="rounded-2xl border border-line bg-card/85 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                  1. Organization Name
                </div>
                <input
                  value={orgName}
                  onChange={(e) => onOrgNameChange(e.target.value)}
                  aria-label="Organization name"
                  className="bg-transparent text-lg font-bold text-ink-strong focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-line bg-canvas px-3 py-2">
              <UserCheck className="h-4 w-4 shrink-0 text-accent" />
              <div>
                <div className="text-[10px] font-medium text-ink-subtle">
                  2. Main Agent (You talk to)
                </div>
                <div className="relative flex items-center">
                  <select
                    value={mainEntry?.key ?? ""}
                    onChange={(e) => setMainAgentKey(e.target.value)}
                    className="appearance-none bg-transparent pr-5 text-xs font-semibold text-ink-strong focus:outline-none"
                  >
                    {allAgents.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.member.name} · {a.member.role} ({a.team.name})
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0 h-3 w-3 text-ink-subtle" />
                </div>
              </div>
            </div>
          </div>

          {/* Visual Flow Chain */}
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line/70 pt-3 text-[11px] text-ink-muted">
            <span className="rounded-full border border-line bg-canvas px-2.5 py-0.5 font-medium text-ink-strong">
              You
            </span>
            <ArrowRight className="h-3 w-3 text-ink-subtle" />
            <span className="rounded-full border border-accent/40 bg-accent-soft px-2.5 py-0.5 font-semibold text-accent">
              {mainEntry ? `${mainEntry.member.name} (${mainEntry.member.role})` : "Main Agent"}
            </span>
            <ArrowRight className="h-3 w-3 text-ink-subtle" />
            {teams.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTeamId(t.id)}
                className={`rounded-full border px-2.5 py-0.5 transition ${
                  t.id === activeTeam?.id
                    ? "border-accent bg-accent font-medium text-accent-fg"
                    : "border-line bg-canvas text-ink hover:text-ink-strong"
                }`}
              >
                {t.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowPresetPicker((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-line px-2.5 py-0.5 text-ink-subtle transition hover:border-accent hover:text-accent"
            >
              <Plus className="h-3 w-3" />
              Add team
            </button>
          </div>

          {showPresetPicker && (
            <div className="mt-3 flex flex-wrap gap-2 rounded-xl border border-line bg-canvas p-3">
              <span className="w-full text-[11px] font-medium text-ink-muted">
                Pick a preset team to add to <strong>{orgName}</strong>:
              </span>
              {TEAM_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleAddPresetTeam(p.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink-strong transition hover:border-accent"
                >
                  <Users className="h-3.5 w-3.5 text-accent" />
                  + {p.name}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Step 3: Talk to Your Main Agent */}
        <section className="rounded-2xl border border-line bg-card/85 p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink-strong">
                3. Talk to {mainEntry ? mainEntry.member.name : "Your Team"}
              </h2>
              <p className="text-[11px] text-ink-muted">
                Send one goal — {mainEntry ? mainEntry.member.name : "the lead"} responds first, then{" "}
                <strong>{activeTeam?.name}</strong> follows up automatically.
              </p>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClearMessages}
                className="text-[11px] text-ink-subtle hover:text-ink-strong"
              >
                Clear
              </button>
            )}
          </div>

          <form onSubmit={handleRunRound} className="mb-3 flex gap-2">
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={`Message ${mainEntry ? mainEntry.member.name : "your team"}…`}
              className="flex-1 rounded-xl border border-line bg-canvas px-3.5 py-2 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={running || !topic.trim() || members.every((m) => !m.enabled)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-medium text-accent-fg transition hover:opacity-90 disabled:opacity-45"
            >
              <Play className="h-3.5 w-3.5" />
              {running ? "Running…" : "Send"}
            </button>
          </form>

          <div className="max-h-60 space-y-2 overflow-y-auto">
            {messages.length === 0 ? (
              <p className="py-3 text-center text-xs text-ink-subtle">
                Type a goal above — your agents will reply in order here.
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

        {/* Active Team Members & Connections */}
        {activeTeam && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                <span className="font-semibold text-ink-strong">{activeTeam.name}</span>
                <span>connected with:</span>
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
                className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-ink-strong hover:border-accent"
              >
                {creatingAgent ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {creatingAgent ? "Cancel" : "Add agent"}
              </button>
            </div>

            {creatingAgent && (
              <form
                onSubmit={handleCreateAgent}
                className="space-y-2.5 rounded-xl border border-line bg-card/85 p-4"
              >
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Agent name"
                    className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
                    required
                  />
                  <input
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="Role (e.g. Designer)"
                    className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
                    required
                  />
                </div>
                <textarea
                  rows={2}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="What is this agent responsible for?"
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
              {members.map((m) => {
                const isMain = mainEntry?.key === `${activeTeam.id}::${m.id}`;
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-4 ${
                      isMain ? "border-accent/50 bg-accent-soft/40" : "border-line bg-card/70"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-ink-strong">
                          {m.name}
                          {isMain && (
                            <span className="rounded bg-accent px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent-fg">
                              Main
                            </span>
                          )}
                        </div>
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
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
