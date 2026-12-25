import React, { useState } from "react";
import {
  ArrowRight,
  Building2,
  ChevronDown,
  Play,
  Plus,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { relativeTime, sendTurn, uid } from "../bridge";
import {
  TEAM_PRESETS,
  type AgentMode,
  type Message,
  type ModelProfile,
  type Organization,
  type TeamGroup,
  type TeamMember,
  type TeamMessage,
} from "../types";

interface TeamViewProps {
  organization: Organization;
  activeTeamId: string;
  messages: TeamMessage[];
  activeModel: ModelProfile;
  workspacePath: string;
  mode: AgentMode;
  canDeleteOrg: boolean;
  onSelectTeam: (teamId: string) => void;
  onUpdateOrg: (updater: (org: Organization) => Organization) => void;
  onDeleteOrg: () => void;
  onAddMessage: (msg: TeamMessage) => void;
  onClearMessages: () => void;
  initialSubView?: "chat" | "manage";
}

export const TeamView: React.FC<TeamViewProps> = ({
  organization,
  activeTeamId,
  messages,
  activeModel,
  workspacePath,
  mode,
  canDeleteOrg,
  onSelectTeam,
  onUpdateOrg,
  onDeleteOrg,
  onAddMessage,
  onClearMessages,
  initialSubView = "chat",
}) => {
  const [subView, setSubView] = useState<"chat" | "manage">(initialSubView);
  const [showPresetPicker, setShowPresetPicker] = useState(false);
  const [creatingAgent, setCreatingAgent] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [goal, setGoal] = useState("");
  const [topic, setTopic] = useState("");
  const [running, setRunning] = useState(false);

  const teams = organization.teams;
  const allAgents = teams.flatMap((t) =>
    t.members.map((m) => ({ key: m.id, team: t, member: m }))
  );
  const mainEntry =
    allAgents.find((a) => a.member.id === organization.mainAgentId) ?? allAgents[0];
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
    onUpdateOrg((org) => ({
      ...org,
      mainAgentId: org.mainAgentId ?? clonedMembers[0]?.id ?? null,
      teams: [...org.teams, newTeam],
    }));
    onSelectTeam(newId);
    setShowPresetPicker(false);
  };

  const handleDeleteTeam = (teamId: string) => {
    onUpdateOrg((org) => {
      const nextTeams = org.teams.filter((t) => t.id !== teamId);
      return { ...org, teams: nextTeams };
    });
  };

  const handleToggleTeamLink = (targetTeamId: string) => {
    if (!activeTeam || targetTeamId === activeTeam.id) return;
    onUpdateOrg((org) => ({
      ...org,
      teams: org.teams.map((t) => {
        if (t.id !== activeTeam.id) return t;
        const exists = t.connectedTeams.includes(targetTeamId);
        return {
          ...t,
          connectedTeams: exists
            ? t.connectedTeams.filter((x) => x !== targetTeamId)
            : [...t.connectedTeams, targetTeamId],
        };
      }),
    }));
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
    onUpdateOrg((org) => ({
      ...org,
      mainAgentId: org.mainAgentId ?? newAgent.id,
      teams: org.teams.map((t) =>
        t.id === activeTeam.id ? { ...t, members: [...t.members, newAgent] } : t
      ),
    }));
    setName("");
    setRole("");
    setGoal("");
    setCreatingAgent(false);
  };

  const handleToggleMember = (memberId: string) => {
    if (!activeTeam) return;
    onUpdateOrg((org) => ({
      ...org,
      teams: org.teams.map((t) =>
        t.id === activeTeam.id
          ? {
              ...t,
              members: t.members.map((m) =>
                m.id === memberId ? { ...m, enabled: !m.enabled } : m
              ),
            }
          : t
      ),
    }));
  };

  const handleDeleteMember = (memberId: string) => {
    if (!activeTeam) return;
    onUpdateOrg((org) => ({
      ...org,
      mainAgentId: org.mainAgentId === memberId ? null : org.mainAgentId,
      teams: org.teams.map((t) =>
        t.id === activeTeam.id
          ? { ...t, members: t.members.filter((m) => m.id !== memberId) }
          : t
      ),
    }));
  };

  const handleRunRound = async (e: React.FormEvent) => {
    e.preventDefault();
    const goalText = topic.trim();
    const active = members.filter((m) => m.enabled);
    if (!activeTeam || !goalText || active.length === 0 || running) return;

    setRunning(true);
    const ordered =
      mainEntry && mainEntry.team.id === activeTeam.id
        ? [mainEntry.member, ...active.filter((m) => m.id !== mainEntry.member.id)]
        : active;

    const transcript: string[] = [
      `ORG: ${organization.name} | MAIN AGENT: ${mainEntry ? `${mainEntry.member.name} (${mainEntry.member.role})` : "Team"} | TEAM: ${activeTeam.name}`,
      `USER: ${goalText}`,
    ];
    onAddMessage({
      id: uid(),
      memberId: "user",
      memberName: "You",
      memberRole: organization.name,
      content: goalText,
      created_at: new Date().toISOString(),
    });
    setTopic("");

    try {
      for (const member of ordered) {
        const promptText = [
          `You are ${member.name}, the ${member.role} on the ${activeTeam.name} team at ${organization.name}.`,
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

  if (subView === "chat") {
    return (
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Clean Org Chat Header */}
        <div className="flex items-center justify-between gap-4 border-b border-line/80 px-6 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-ink-strong">{organization.name}</div>
              <div className="text-[11px] text-ink-muted">
                Talking to{" "}
                <strong className="text-ink-strong">
                  {mainEntry ? `${mainEntry.member.name} (${mainEntry.member.role})` : "Team"}
                </strong>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClearMessages}
                className="rounded-lg px-2.5 py-1.5 text-xs text-ink-muted hover:bg-hover hover:text-ink-strong"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => setSubView("manage")}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-1.5 text-xs font-medium text-ink-strong transition hover:border-accent hover:text-accent"
            >
              <Users className="h-3.5 w-3.5" />
              Manage Team
            </button>
          </div>
        </div>

        {/* Normal Chat Stream */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          <div className="mx-auto max-w-3xl space-y-4">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center pt-20 text-center">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-card text-accent">
                  <UserCheck className="h-5 w-5" />
                </div>
                <h2 className="text-lg font-semibold text-ink-strong">
                  Chat with {mainEntry ? mainEntry.member.name : organization.name}
                </h2>
                <p className="mt-1 max-w-sm text-xs text-ink-muted">
                  Send a goal to {mainEntry ? `${mainEntry.member.name} (${mainEntry.member.role})` : "your main agent"}. Click{" "}
                  <strong>Manage Team</strong> above to add teams or agents.
                </p>
              </div>
            ) : (
              messages.map((m) =>
                m.memberId === "user" ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[78%] rounded-2xl border border-line bg-card/95 px-4 py-2.5 text-[14px] text-ink-strong shadow-sm">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div key={m.id} className="space-y-1">
                    <div className="text-[11px] font-medium text-ink-muted">
                      <span className="font-semibold text-ink-strong">{m.memberName}</span>{" "}
                      <span className="text-accent">· {m.memberRole}</span>
                      <span className="ml-2 text-ink-subtle">{relativeTime(m.created_at)}</span>
                    </div>
                    <div className="text-[14px] leading-relaxed text-ink-strong">{m.content}</div>
                  </div>
                )
              )
            )}
          </div>
        </div>

        {/* Clean Chat Composer */}
        <form onSubmit={handleRunRound} className="px-6 pb-5 pt-2">
          <div className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border border-line bg-card/95 px-4 py-2.5 shadow-sm">
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={`Message ${mainEntry ? mainEntry.member.name : organization.name}…`}
              className="flex-1 bg-transparent text-[14px] text-ink-strong placeholder:text-ink-subtle focus:outline-none"
            />
            <button
              type="submit"
              disabled={running || !topic.trim() || members.every((m) => !m.enabled)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-fg shadow-sm transition hover:opacity-90 disabled:opacity-45"
              aria-label="Send message"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-8 py-7">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubView("chat")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink-strong hover:border-accent"
          >
            ← Back to Chat
          </button>
          <span className="text-xs text-ink-muted">Managing <strong>{organization.name}</strong></span>
        </div>

        {/* Org Header + Main Agent */}
        <section className="rounded-2xl border border-line bg-card/85 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                  Organization
                </div>
                <input
                  value={organization.name}
                  onChange={(e) =>
                    onUpdateOrg((org) => ({ ...org, name: e.target.value }))
                  }
                  aria-label="Organization name"
                  className="bg-transparent text-lg font-bold text-ink-strong focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              {allAgents.length > 0 && (
                <div className="flex items-center gap-2 rounded-xl border border-line bg-canvas px-3 py-2">
                  <UserCheck className="h-4 w-4 shrink-0 text-accent" />
                  <div>
                    <div className="text-[10px] font-medium text-ink-subtle">Main Agent</div>
                    <div className="relative flex items-center">
                      <select
                        value={mainEntry?.member.id ?? ""}
                        onChange={(e) =>
                          onUpdateOrg((org) => ({ ...org, mainAgentId: e.target.value }))
                        }
                        className="appearance-none bg-transparent pr-5 text-xs font-semibold text-ink-strong focus:outline-none"
                      >
                        {allAgents.map((a) => (
                          <option key={a.key} value={a.member.id}>
                            {a.member.name} · {a.member.role} ({a.team.name})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-0 h-3 w-3 text-ink-subtle" />
                    </div>
                  </div>
                </div>
              )}
              {canDeleteOrg && (
                <button
                  type="button"
                  onClick={onDeleteOrg}
                  className="rounded-lg border border-line bg-canvas p-2 text-ink-subtle hover:border-red-400 hover:text-red-600"
                  title="Delete organization"
                  aria-label="Delete organization"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Visual Flow */}
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line/70 pt-3 text-[11px] text-ink-muted">
            <span className="rounded-full border border-line bg-canvas px-2.5 py-0.5 font-medium text-ink-strong">
              You
            </span>
            <ArrowRight className="h-3 w-3 text-ink-subtle" />
            <span className="rounded-full border border-accent/40 bg-accent-soft px-2.5 py-0.5 font-semibold text-accent">
              {mainEntry ? `${mainEntry.member.name} (${mainEntry.member.role})` : "No Main Agent"}
            </span>
            <ArrowRight className="h-3 w-3 text-ink-subtle" />
            {teams.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTeam(t.id)}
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
                Add a preset team to <strong>{organization.name}</strong>:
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

        {/* Talk to Main Agent */}
        <section className="rounded-2xl border border-line bg-card/85 p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink-strong">
                Talk to {mainEntry ? mainEntry.member.name : organization.name}
              </h2>
              <p className="text-[11px] text-ink-muted">
                Send one goal — {mainEntry ? mainEntry.member.name : "your lead"} replies first, then{" "}
                <strong>{activeTeam?.name ?? "your team"}</strong> follows up.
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

          <div className="max-h-56 space-y-2 overflow-y-auto">
            {messages.length === 0 ? (
              <p className="py-3 text-center text-xs text-ink-subtle">
                No messages yet — send a goal above.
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

        {/* Active Team Agents */}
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
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCreatingAgent((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-ink-strong hover:border-accent"
                >
                  {creatingAgent ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  {creatingAgent ? "Cancel" : "Add agent"}
                </button>
                {teams.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteTeam(activeTeam.id)}
                    className="rounded-lg p-1.5 text-ink-subtle hover:bg-hover hover:text-red-600"
                    title={`Delete ${activeTeam.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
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
                const isMain = mainEntry?.member.id === m.id;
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
