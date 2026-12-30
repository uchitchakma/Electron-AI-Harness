import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  ArrowLeft,
  ArrowUp,
  Building2,
  ChevronDown,
  ChevronRight,
  Mic,
  Cpu,
  Globe,
  Plus,
  Search,
  Shield,
  Square,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { sendTurn, uid } from "../bridge";
import { ElectronLogo } from "./ElectronLogo";
import { MessageRow } from "./MessageRow";
import {
  DEFAULT_MAIN_AGENT_PERMISSIONS,
  TEAM_PRESETS,
  type AgentMode,
  type MainAgentPermissions,
  type Message,
  type ModelProfile,
  type Organization,
  type TeamGroup,
  type TeamMember,
  type TeamMessage,
} from "../types";

function getModelProviderLabel(m: ModelProfile): string {
  if (m.bundled || m.kind === "local_gguf") return "Built-in";
  const url = (m.base_url ?? "").toLowerCase();
  if (url.includes("opencode.ai")) return "OpenCode Zen";
  if (url.includes("api.groq.com")) return "Groq";
  if (url.includes("openrouter.ai")) return "OpenRouter";
  if (url.includes("generativelanguage.googleapis.com")) return "Google Gemini";
  if (url.includes("api.openai.com")) return "OpenAI";
  if (url.includes("11434")) return "Ollama";
  const parts = m.subtitle.split("·").map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1) return parts[parts.length - 1];
  try {
    if (m.base_url) return new URL(m.base_url).hostname.replace(/^www\./, "");
  } catch {
    // ignore malformed URL
  }
  return "Other";
}

function groupModelsByProvider(models: ModelProfile[]): Array<{ provider: string; items: ModelProfile[] }> {
  const map = new Map<string, ModelProfile[]>();
  for (const m of models) {
    const provider = getModelProviderLabel(m);
    const list = map.get(provider);
    if (list) list.push(m);
    else map.set(provider, [m]);
  }
  const groups = Array.from(map.entries()).map(([provider, items]) => ({ provider, items }));
  groups.sort((a, b) => {
    if (a.provider === "Built-in") return -1;
    if (b.provider === "Built-in") return 1;
    return 0;
  });
  return groups;
}

interface TeamViewProps {
  organization: Organization;
  activeTeamId: string;
  messages: TeamMessage[];
  models: ModelProfile[];
  activeModel: ModelProfile;
  onSelectModel: (id: string) => void;
  onOpenModels: () => void;
  workspacePath: string;
  mode: AgentMode;
  canDeleteOrg: boolean;
  onSelectTeam: (teamId: string) => void;
  onUpdateOrg: (updater: (org: Organization) => Organization) => void;
  onDeleteOrg: () => void;
  onAddMessage: (msg: TeamMessage) => void;
  onClearMessages: () => void;
  openManageSignal?: number;
}

export const TeamView: React.FC<TeamViewProps> = ({
  organization,
  activeTeamId,
  messages,
  models,
  activeModel,
  onSelectModel,
  onOpenModels,
  workspacePath,
  mode,
  canDeleteOrg,
  onSelectTeam,
  onUpdateOrg,
  onDeleteOrg,
  onAddMessage,
  onClearMessages,
  openManageSignal = 0,
}) => {
  const [subView, setSubView] = useState<"chat" | "manage">(
    openManageSignal > 0 ? "manage" : "chat"
  );
  useEffect(() => {
    if (openManageSignal > 0) setSubView("manage");
  }, [openManageSignal]);
  const [modalTeamId, setModalTeamId] = useState<string | null>(null);
  const [showPresetPicker, setShowPresetPicker] = useState(false);
  const [addAgentModalOpen, setAddAgentModalOpen] = useState(false);
  const [agentName, setAgentName] = useState("");
  const [agentRole, setAgentRole] = useState("");
  const [agentGoal, setAgentGoal] = useState("");
  const [topic, setTopic] = useState("");
  const [running, setRunning] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState<string>(
    () => organization.mainAgentId ?? organization.teams[0]?.members[0]?.id ?? ""
  );
  const [agentMenuOpen, setAgentMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [collapsedProviders, setCollapsedProviders] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem("eai_harness_collapsed_providers_v1");
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const toggleProviderCollapsed = (provider: string) => {
    setCollapsedProviders((prev) => {
      const next = { ...prev, [provider]: !prev[provider] };
      try {
        localStorage.setItem("eai_harness_collapsed_providers_v1", JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [confirm24x7Open, setConfirm24x7Open] = useState(false);
  const [cyclesRun, setCyclesRun] = useState(0);
  const [lastCycleAt, setLastCycleAt] = useState<string | null>(null);
  const [nextRunSec, setNextRunSec] = useState<number>(
    (organization.heartbeatMinutes ?? 5) * 60
  );
  const runningRef = useRef(false);
  const isLive24x7 = organization.active === true;
  const heartbeatMinutes = organization.heartbeatMinutes ?? 5;

  const teams = organization.teams;
  const allAgents = teams.flatMap((t) =>
    t.members.map((m) => ({ key: m.id, team: t, member: m }))
  );
  const mainEntry =
    allAgents.find((a) => a.member.id === organization.mainAgentId) ?? allAgents[0];
  const selectedEntry =
    allAgents.find((a) => a.member.id === selectedAgentId) ?? mainEntry ?? null;
  const visibleMessages = selectedEntry
    ? messages.filter(
        (m) =>
          m.memberId === selectedEntry.member.id ||
          m.targetMemberId === selectedEntry.member.id
      )
    : messages;
  const modalTeam = modalTeamId ? teams.find((t) => t.id === modalTeamId) ?? null : null;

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

  const handleAddBlankTeam = () => {
    const newId = uid();
    const newTeam: TeamGroup = {
      id: newId,
      name: "New Team",
      preset: "custom",
      members: [],
      connectedTeams: teams[0] ? [teams[0].id] : [],
    };
    onUpdateOrg((org) => ({ ...org, teams: [...org.teams, newTeam] }));
    setModalTeamId(newId);
    setShowPresetPicker(false);
  };

  const mainPermissions: MainAgentPermissions = {
    ...DEFAULT_MAIN_AGENT_PERMISSIONS,
    ...(organization.mainAgentPermissions ?? {}),
  };

  const mainPermPrompt = () => {
    const allowed: string[] = [];
    const denied: string[] = [];
    const labels: Array<[keyof MainAgentPermissions, string]> = [
      ["communicateWithAgents", "communicate with other agents"],
      ["distributeWork", "distribute and assign work"],
      ["runAutomations", "keep automations running continuously"],
      ["addTeams", "add new teams"],
      ["addAgents", "add new agents"],
      ["deleteTeamsOrAgents", "delete teams or agents"],
    ];
    for (const [k, label] of labels) {
      if (mainPermissions[k]) allowed.push(label);
      else denied.push(label);
    }
    return [
      allowed.length ? `Allowed permissions: ${allowed.join(", ")}.` : "",
      denied.length ? `Restricted (do NOT do without user approval): ${denied.join(", ")}.` : "",
    ]
      .filter(Boolean)
      .join(" ");
  };

  const handleToggleMainPerm = (key: keyof MainAgentPermissions) => {
    onUpdateOrg((org) => ({
      ...org,
      mainAgentPermissions: {
        ...DEFAULT_MAIN_AGENT_PERMISSIONS,
        ...(org.mainAgentPermissions ?? {}),
        [key]: !(org.mainAgentPermissions?.[key] ?? DEFAULT_MAIN_AGENT_PERMISSIONS[key]),
      },
    }));
  };

  const pickAvatarImage = (onDataUrl: (url: string) => void) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") onDataUrl(reader.result);
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  const enabledModels = models.filter((m) => m.enabled !== false);
  const resolveAgentModel = (member?: TeamMember): ModelProfile => {
    if (member?.modelId) {
      const found = models.find((m) => m.id === member.modelId);
      if (found) return found;
    }
    return activeModel;
  };
  const composerModel = selectedEntry ? resolveAgentModel(selectedEntry.member) : activeModel;

  const handleUpdateAgentModel = (teamId: string, memberId: string, modelId?: string) => {
    onUpdateOrg((org) => ({
      ...org,
      teams: org.teams.map((t) =>
        t.id === teamId
          ? {
              ...t,
              members: t.members.map((m) =>
                m.id === memberId ? { ...m, modelId: modelId || undefined } : m
              ),
            }
          : t
      ),
    }));
  };

  const orgToolsPrompt = () => {
    const lines: string[] = [];
    if (mainPermissions.communicateWithAgents || mainPermissions.distributeWork) {
      lines.push(
        '- Message/delegate to another agent: <org_action>{"action":"message_agent","to":"AgentName","message":"task or question"}</org_action>'
      );
    }
    if (mainPermissions.addTeams) {
      lines.push(
        '- Create a new team: <org_action>{"action":"add_team","name":"TeamName"}</org_action>'
      );
    }
    if (mainPermissions.addAgents) {
      lines.push(
        '- Add a new agent: <org_action>{"action":"add_agent","team":"TeamName","name":"Name","role":"Role","goal":"Instructions"}</org_action>'
      );
    }
    if (mainPermissions.deleteTeamsOrAgents) {
      lines.push(
        '- Delete a non-main agent: <org_action>{"action":"delete_agent","name":"AgentName"}</org_action>'
      );
      lines.push(
        '- Delete a non-main team: <org_action>{"action":"delete_team","name":"TeamName"}</org_action>'
      );
    }
    if (lines.length === 0) return "";
    return `Available org actions (emit at most 2 per turn):\n${lines.join("\n")}`;
  };

  const executeOrgActions = async (rawText: string, sender: TeamMember) => {
    const re = /<org_action>\s*(\{[\s\S]*?\})\s*<\/org_action>/gi;
    let match: RegExpExecArray | null;
    const actions: Array<Record<string, unknown>> = [];
    while ((match = re.exec(rawText)) !== null && actions.length < 3) {
      try {
        const parsed = JSON.parse(match[1]);
        if (parsed && typeof parsed.action === "string") actions.push(parsed);
      } catch {
        // ignore malformed action json
      }
    }
    for (const act of actions) {
      const kind = String(act.action);
      if (kind === "message_agent") {
        if (!mainPermissions.communicateWithAgents && !mainPermissions.distributeWork) continue;
        const toName = String(act.to ?? "").trim();
        const msg = String(act.message ?? "").trim();
        if (!toName || !msg) continue;
        const target = allAgents.find(
          (a) => a.member.name.toLowerCase() === toName.toLowerCase()
        );
        if (!target || target.member.id === sender.id) continue;
        onAddMessage({
          id: uid(),
          memberId: sender.id,
          memberName: sender.name,
          memberRole: sender.role,
          targetMemberId: target.member.id,
          targetName: target.member.name,
          content: msg,
          created_at: new Date().toISOString(),
        });
        const targetModel = resolveAgentModel(target.member);
        const reply = await sendTurn({
          model: targetModel,
          workspacePath,
          history: [
            {
              id: uid(),
              role: "user",
              content: [
                `You are ${target.member.name} (${target.member.role}) on the ${target.team.name} team at ${organization.name}.`,
                `Instructions: ${target.member.goal}`,
                `${sender.name} (${sender.role}) says: ${msg}`,
                "Reply concisely in 1-2 sentences with your update or deliverable.",
              ].join("\n\n"),
              created_at: new Date().toISOString(),
            },
          ],
          mode,
        });
        onAddMessage({
          id: uid(),
          memberId: target.member.id,
          memberName: target.member.name,
          memberRole: `${target.team.name} · ${target.member.role} · ${targetModel.name}`,
          targetMemberId: sender.id,
          targetName: sender.name,
          content: reply.content.trim() || "(no update)",
          created_at: new Date().toISOString(),
        });
      } else if (kind === "add_team" && mainPermissions.addTeams) {
        const name = String(act.name ?? "").trim();
        if (!name) continue;
        const newTeam: TeamGroup = {
          id: uid(),
          name,
          preset: "custom",
          members: [],
          connectedTeams: teams[0] ? [teams[0].id] : [],
        };
        onUpdateOrg((org) => ({ ...org, teams: [...org.teams, newTeam] }));
      } else if (kind === "add_agent" && mainPermissions.addAgents) {
        const name = String(act.name ?? "").trim();
        const role = String(act.role ?? "Specialist").trim();
        if (!name) continue;
        const teamName = String(act.team ?? "").trim().toLowerCase();
        const targetTeam =
          teams.find((t) => t.name.toLowerCase() === teamName) ?? teams[0];
        if (!targetTeam) continue;
        const newAgent: TeamMember = {
          id: uid(),
          name,
          role,
          goal: String(act.goal ?? `Act as ${role} for ${organization.name}.`).trim(),
          enabled: true,
          connectedTo: [],
        };
        onUpdateOrg((org) => ({
          ...org,
          teams: org.teams.map((t) =>
            t.id === targetTeam.id ? { ...t, members: [...t.members, newAgent] } : t
          ),
        }));
      } else if (kind === "delete_agent" && mainPermissions.deleteTeamsOrAgents) {
        const name = String(act.name ?? "").trim().toLowerCase();
        const found = allAgents.find((a) => a.member.name.toLowerCase() === name);
        if (!found || isLockedAgent(found.member)) continue;
        handleDeleteAgent(found.team.id, found.member.id);
      } else if (kind === "delete_team" && mainPermissions.deleteTeamsOrAgents) {
        const name = String(act.name ?? "").trim().toLowerCase();
        const found = teams.find((t) => t.name.toLowerCase() === name);
        if (!found || found.members.some(isLockedAgent)) continue;
        handleDeleteTeam(found.id);
      }
    }
  };

  const runAutonomousCycle = async () => {
    if (!mainEntry || runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    try {
      const roster = allAgents
        .map((a) => `- ${a.member.name} (${a.member.role}, ${a.team.name})`)
        .join("\n");
      const recent = messages
        .slice(-6)
        .map((m) => `${m.memberName}${m.targetName ? ` → ${m.targetName}` : ""}: ${m.content}`)
        .join("\n");
      const prompt = [
        `You are ${mainEntry.member.name}, the ${mainEntry.member.role} running an autonomous 24x7 check-in at ${organization.name}.`,
        `Your instructions: ${mainEntry.member.goal}`,
        mainPermPrompt(),
        orgToolsPrompt(),
        `Team roster:\n${roster}`,
        recent ? `Recent activity:\n${recent}` : "No recent messages yet.",
        "Decide the single most useful check-in or next task right now in 1-2 concise sentences. Emit an <org_action> only if delegating or updating teams/agents.",
      ]
        .filter(Boolean)
        .join("\n\n");

      const model = resolveAgentModel(mainEntry.member);
      const reply = await sendTurn({
        model,
        workspacePath,
        history: [{ id: uid(), role: "user", content: prompt, created_at: new Date().toISOString() }],
        mode,
      });
      const raw = reply.content.trim();
      const display = raw.replace(/<org_action>[\s\S]*?<\/org_action>/gi, "").trim() || raw || "(checked in — standing by)";
      onAddMessage({
        id: uid(),
        memberId: mainEntry.member.id,
        memberName: mainEntry.member.name,
        memberRole: `24×7 Cycle · ${mainEntry.member.role} · ${model.name}`,
        targetMemberId: "user",
        targetName: "You",
        content: display,
        created_at: new Date().toISOString(),
      });
      await executeOrgActions(raw, mainEntry.member);
      setCyclesRun((c) => c + 1);
      setLastCycleAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    } catch (err) {
      onAddMessage({
        id: uid(),
        memberId: mainEntry.member.id,
        memberName: mainEntry.member.name,
        memberRole: "24×7 Cycle Error",
        targetMemberId: "user",
        targetName: "You",
        content: err instanceof Error ? err.message : "Autonomous cycle failed.",
        created_at: new Date().toISOString(),
      });
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  };

  useEffect(() => {
    if (!isLive24x7) {
      setNextRunSec(heartbeatMinutes * 60);
      return;
    }
    setNextRunSec(heartbeatMinutes * 60);
    const tick = window.setInterval(() => {
      setNextRunSec((prev) => {
        if (prev <= 1) {
          void runAutonomousCycle();
          return heartbeatMinutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(tick);
  }, [isLive24x7, heartbeatMinutes, organization.id]);

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const handleUpdateAgentName = (teamId: string, memberId: string, name: string) => {
    onUpdateOrg((org) => ({
      ...org,
      teams: org.teams.map((t) =>
        t.id === teamId
          ? { ...t, members: t.members.map((m) => (m.id === memberId ? { ...m, name } : m)) }
          : t
      ),
    }));
  };

  const isLockedAgent = (m: TeamMember) =>
    Boolean(m.locked || m.id === organization.mainAgentId || m.id === "ceo");

  const handleDeleteTeam = (teamId: string) => {
    const team = teams.find((t) => t.id === teamId);
    if (team?.members.some(isLockedAgent)) return;
    onUpdateOrg((org) => ({
      ...org,
      teams: org.teams.filter((t) => t.id !== teamId),
    }));
    if (modalTeamId === teamId) setModalTeamId(null);
  };

  const handleToggleTeamLink = (teamId: string, targetTeamId: string) => {
    if (teamId === targetTeamId) return;
    onUpdateOrg((org) => ({
      ...org,
      teams: org.teams.map((t) => {
        if (t.id !== teamId) return t;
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

  const handleAddAgent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTeam || !agentName.trim() || !agentRole.trim()) return;
    const newAgent: TeamMember = {
      id: uid(),
      name: agentName.trim(),
      role: agentRole.trim(),
      goal: agentGoal.trim() || `Act as ${agentRole.trim()} and help the team.`,
      enabled: true,
      connectedTo: [],
    };
    onUpdateOrg((org) => ({
      ...org,
      mainAgentId: org.mainAgentId ?? newAgent.id,
      teams: org.teams.map((t) =>
        t.id === modalTeam.id ? { ...t, members: [...t.members, newAgent] } : t
      ),
    }));
    setAgentName("");
    setAgentRole("");
    setAgentGoal("");
    setAddAgentModalOpen(false);
  };

  const handleUpdateAgentGoal = (teamId: string, memberId: string, goal: string) => {
    onUpdateOrg((org) => ({
      ...org,
      teams: org.teams.map((t) =>
        t.id === teamId
          ? { ...t, members: t.members.map((m) => (m.id === memberId ? { ...m, goal } : m)) }
          : t
      ),
    }));
  };

  const handleToggleAgent = (teamId: string, memberId: string) => {
    const found = teams.find((t) => t.id === teamId)?.members.find((m) => m.id === memberId);
    if (found && isLockedAgent(found)) return;
    onUpdateOrg((org) => ({
      ...org,
      teams: org.teams.map((t) =>
        t.id === teamId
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

  const handleDeleteAgent = (teamId: string, memberId: string) => {
    const found = teams.find((t) => t.id === teamId)?.members.find((m) => m.id === memberId);
    if (found && isLockedAgent(found)) return;
    onUpdateOrg((org) => ({
      ...org,
      teams: org.teams.map((t) =>
        t.id === teamId ? { ...t, members: t.members.filter((m) => m.id !== memberId) } : t
      ),
    }));
  };

  const handleRunRound = async (e: React.FormEvent) => {
    e.preventDefault();
    const goalText = topic.trim();
    if (!goalText || allAgents.length === 0 || running) return;

    // Check if user @mentioned a specific agent directly in the message
    const mentionedEntry = !selectedEntry
      ? allAgents.find((a) => {
          const escaped = a.member.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          return new RegExp(`@${escaped}\\b`, "i").test(goalText);
        }) ?? null
      : null;

    const directTarget = selectedEntry ?? mentionedEntry;

    if (directTarget) {
      setRunning(true);
      const userMsg: TeamMessage = {
        id: uid(),
        memberId: "user",
        memberName: "You",
        memberRole: organization.name,
        targetMemberId: directTarget.member.id,
        targetName: directTarget.member.name,
        content: goalText,
        created_at: new Date().toISOString(),
      };
      onAddMessage(userMsg);
      setTopic("");

      try {
        const recentForAgent = [...messages, userMsg]
          .filter(
            (m) =>
              m.memberId === directTarget.member.id ||
              m.targetMemberId === directTarget.member.id
          )
          .slice(-8)
          .map((m) =>
            m.memberId === "user"
              ? `USER → ${directTarget.member.name}: ${m.content}`
              : `${m.memberName} (${m.memberRole}): ${m.content}`
          );

        const promptText = [
          `You are ${directTarget.member.name}, the ${directTarget.member.role} on the ${directTarget.team.name} team at ${organization.name}.`,
          `Your instructions: ${directTarget.member.goal}`,
          isLockedAgent(directTarget.member) ? mainPermPrompt() : "",
          isLockedAgent(directTarget.member) ? orgToolsPrompt() : "",
          "The user is commanding you directly. Respond clearly and concisely with your answer or next action.",
          recentForAgent.join("\n"),
        ]
          .filter(Boolean)
          .join("\n\n");

        const history: Message[] = [
          { id: uid(), role: "user", content: promptText, created_at: new Date().toISOString() },
        ];
        const targetModel = resolveAgentModel(directTarget.member);
        const reply = await sendTurn({ model: targetModel, workspacePath, history, mode });
        const raw = reply.content.trim();
        const clean =
          raw.replace(/<org_action>[\s\S]*?<\/org_action>/gi, "").trim() || raw || "(no update)";
        onAddMessage({
          id: uid(),
          memberId: directTarget.member.id,
          memberName: directTarget.member.name,
          memberRole: `${directTarget.team.name} · ${directTarget.member.role} · ${targetModel.name}`,
          targetMemberId: "user",
          targetName: "You",
          content: clean,
          created_at: new Date().toISOString(),
        });
        if (isLockedAgent(directTarget.member)) {
          await executeOrgActions(raw, directTarget.member);
        }
      } finally {
        setRunning(false);
      }
      return;
    }

    // All Agents mode: run a round across the active team so agents talk to each other
    const targetTeam = teams.find((t) => t.id === activeTeamId) ?? mainEntry?.team ?? teams[0];
    const active = (targetTeam?.members ?? []).filter((m) => m.enabled);
    if (!targetTeam || active.length === 0) return;

    setRunning(true);
    const ordered =
      mainEntry && mainEntry.team.id === targetTeam.id
        ? [mainEntry.member, ...active.filter((m) => m.id !== mainEntry.member.id)]
        : active;

    const transcript: string[] = [
      `ORG: ${organization.name} | TEAM: ${targetTeam.name}`,
      `USER: ${goalText}`,
    ];
    onAddMessage({
      id: uid(),
      memberId: "user",
      memberName: "You",
      memberRole: organization.name,
      targetMemberId: ordered[0]?.id,
      targetName: ordered[0]?.name ?? targetTeam.name,
      content: goalText,
      created_at: new Date().toISOString(),
    });
    setTopic("");

    try {
      for (let idx = 0; idx < ordered.length; idx += 1) {
        const member = ordered[idx];
        const nextMember = ordered[idx + 1];
        const promptText = [
          `You are ${member.name}, the ${member.role} on the ${targetTeam.name} team at ${organization.name}.`,
          `Your instructions: ${member.goal}`,
          nextMember
            ? `Reply concisely in 1-2 sentences and hand off clearly to ${nextMember.name} (${nextMember.role}).`
            : "Reply concisely in 1-2 sentences with your final summary or next action.",
          transcript.slice(-6).join("\n"),
        ].join("\n\n");

        const history: Message[] = [
          { id: uid(), role: "user", content: promptText, created_at: new Date().toISOString() },
        ];
        const memberModel = resolveAgentModel(member);
        const reply = await sendTurn({ model: memberModel, workspacePath, history, mode });
        const clean = reply.content.trim() || "(no update)";
        transcript.push(`${member.name} (${member.role}): ${clean}`);
        onAddMessage({
          id: uid(),
          memberId: member.id,
          memberName: member.name,
          memberRole: `${targetTeam.name} · ${member.role} · ${memberModel.name}`,
          targetMemberId: nextMember?.id ?? "user",
          targetName: nextMember ? nextMember.name : "All Agents",
          content: clean,
          created_at: new Date().toISOString(),
        });
      }
    } finally {
      setRunning(false);
    }
  };

  const confirm24x7Modal = confirm24x7Open ? (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={() => setConfirm24x7Open(false)}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-line bg-card p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h4 className="text-base font-semibold text-ink-strong">
          Turn ON 24×7 Autonomous Mode?
        </h4>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
          <strong className="text-ink-strong">{mainEntry?.member.name ?? "Electron"}</strong> will
          automatically wake up every <strong className="text-ink-strong">{heartbeatMinutes} minutes</strong>{" "}
          using <strong className="text-ink-strong">{resolveAgentModel(mainEntry?.member).name}</strong>,
          coordinate with agents, and execute enabled org actions.{" "}
          <strong className="text-amber-500">This will continuously consume tokens.</strong>
        </p>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirm24x7Open(false)}
            className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong hover:bg-hover"
          >
            Keep OFF
          </button>
          <button
            type="button"
            onClick={() => {
              onUpdateOrg((org) => ({ ...org, active: true }));
              setNextRunSec(heartbeatMinutes * 60);
              setConfirm24x7Open(false);
            }}
            className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-black shadow-sm transition hover:bg-amber-400"
          >
            Enable 24×7
          </button>
        </div>
      </div>
    </div>
  ) : null;

  /* -------------------- NORMAL ORG CHAT -------------------- */
  if (subView === "chat") {
    return (
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 border-b border-line/80 px-6 py-3">
          <div className="flex items-center gap-2.5">
            {organization.avatar ? (
              <img
                src={organization.avatar}
                alt={organization.name}
                className="h-8 w-8 rounded-lg object-cover border border-line"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <Building2 className="h-4 w-4" />
              </div>
            )}
            <div className="relative">
              <div className="text-sm font-semibold text-ink-strong">{organization.name}</div>
              <button
                type="button"
                onClick={() => setAgentMenuOpen((v) => !v)}
                className="mt-0.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 -ml-1.5 text-[11px] text-ink-muted transition hover:bg-hover hover:text-ink-strong"
              >
                <span>
                  {selectedEntry ? (
                    <>
                      <strong className="text-ink-strong">{selectedEntry.member.name}</strong> ({selectedEntry.member.role})
                    </>
                  ) : (
                    <strong className="text-ink-strong">Electron</strong>
                  )}
                </span>
                <ChevronDown className="h-3 w-3 text-ink-subtle" />
              </button>

              {agentMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setAgentMenuOpen(false)}
                  />
                  <div className="absolute left-0 top-12 z-30 w-64 rounded-xl border border-line bg-card p-1.5 shadow-xl">
                    <div className="max-h-72 overflow-y-auto space-y-1.5 pr-0.5">
                      {teams.map((t) => (
                        <div key={t.id}>
                          <div className="px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                            {t.name}
                          </div>
                          {t.members.map((m) => {
                            const active = selectedEntry?.member.id === m.id;
                            const count = messages.filter(
                              (msg) => msg.memberId === m.id || msg.targetMemberId === m.id
                            ).length;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  setSelectedAgentId(m.id);
                                  onSelectTeam(t.id);
                                  setAgentMenuOpen(false);
                                }}
                                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                                  active
                                    ? "bg-accent-soft font-medium text-ink-strong"
                                    : "text-ink hover:bg-hover"
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-medium text-ink-strong">
                                    {m.name}
                                  </div>
                                  <div className="truncate text-[10px] text-ink-muted">
                                    {m.role}
                                  </div>
                                </div>
                                <span className="shrink-0 pl-2 text-[10px] text-ink-subtle">
                                  {count}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                isLive24x7
                  ? onUpdateOrg((org) => ({ ...org, active: false }))
                  : setConfirm24x7Open(true)
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                isLive24x7
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-500 hover:bg-amber-500/25"
                  : "border-line bg-card text-ink-muted hover:text-ink-strong"
              }`}
              title={
                isLive24x7
                  ? `24×7 autonomous mode is ON (next cycle in ${formatCountdown(nextRunSec)}). Click to pause.`
                  : "24×7 autonomous mode is OFF. Click to enable."
              }
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isLive24x7 ? "animate-pulse bg-amber-500" : "bg-ink-subtle"
                }`}
              />
              <span>
                {isLive24x7 ? `24×7 ON · ${formatCountdown(nextRunSec)}` : "24×7 OFF"}
              </span>
            </button>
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
              <Building2 className="h-3.5 w-3.5" />
              Manage Org
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {visibleMessages.length === 0 ? (
              <div className="flex flex-col items-center justify-center pt-20 text-center">
                <div className="mb-3 flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl border border-line bg-card text-accent shadow-sm">
                  {selectedEntry ? (
                    selectedEntry.member.avatar ? (
                      <img src={selectedEntry.member.avatar} alt={selectedEntry.member.name} className="h-full w-full object-cover" />
                    ) : isLockedAgent(selectedEntry.member) ? (
                      <ElectronLogo className="h-7 w-7" />
                    ) : (
                      <UserCheck className="h-5 w-5" />
                    )
                  ) : mainEntry?.member.avatar ? (
                    <img src={mainEntry.member.avatar} alt={mainEntry.member.name} className="h-full w-full object-cover" />
                  ) : (
                    <ElectronLogo className="h-7 w-7" />
                  )}
                </div>
                <h2 className="text-xl font-semibold tracking-tight text-ink-strong">
                  {selectedEntry
                    ? selectedEntry.member.name
                    : mainEntry
                      ? mainEntry.member.name
                      : "Electron"}
                </h2>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ink-muted">
                  {selectedEntry ? (
                    <>
                      Direct chat with <strong className="text-ink-strong">{selectedEntry.member.name}</strong> ({selectedEntry.member.role}). Messages sent here command only this agent, and show all agent-to-agent messages involving them.
                    </>
                  ) : (
                    <>
                      Viewing <strong className="text-ink-strong">All Agents</strong> at {organization.name}. Send a message to start a team round, mention <code className="font-mono text-ink-strong">@Name</code> to command one agent, or pick an agent from the dropdown above.
                    </>
                  )}
                </p>
              </div>
            ) : (
              visibleMessages.map((m) => (
                <MessageRow
                  key={m.id}
                  message={{
                    id: m.id,
                    role: m.memberId === "user" ? "user" : "assistant",
                    content: m.content,
                    thought:
                      m.memberId === "user"
                        ? m.targetName
                          ? `You → ${m.targetName}`
                          : undefined
                        : `${m.memberName}${m.targetName ? ` → ${m.targetName}` : ""} · ${m.memberRole}`,
                    created_at: m.created_at,
                  }}
                />
              ))
            )}
            {running && (
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
                Thinking…
              </div>
            )}
          </div>
        </div>

        {/* Exact Conversation Composer */}
        <form onSubmit={handleRunRound} className="px-6 pb-5 pt-2">
          <div className="mx-auto max-w-3xl rounded-2xl border border-line bg-card/95 px-4 pb-2.5 pt-3 shadow-sm">
            <textarea
              rows={1}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleRunRound(e);
                }
              }}
              placeholder={
                selectedEntry
                  ? `Command ${selectedEntry.member.name} (${selectedEntry.member.role}) directly…`
                  : `Message all agents in ${organization.name}, or @Name to command one…`
              }
              className="max-h-40 w-full resize-none bg-transparent text-[14px] text-ink-strong placeholder:text-ink-subtle focus:outline-none"
            />
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <div className="relative flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSubView("manage")}
                  className="rounded-lg p-1 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
                  title="Manage Org"
                  aria-label="Manage Org"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setModelMenuOpen((v) => !v)}
                  className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-ink-strong transition hover:bg-hover"
                  title={
                    selectedEntry
                      ? `Change model for ${selectedEntry.member.name}`
                      : "Change default model"
                  }
                >
                  {composerModel.bundled ? (
                    <ElectronLogo className="h-4 w-4 shrink-0" />
                  ) : composerModel.kind === "local_gguf" ? (
                    <Cpu className="h-3.5 w-3.5 text-accent" />
                  ) : (
                    <Globe className="h-3.5 w-3.5 text-ink-muted" />
                  )}
                  <span>{composerModel.name}</span>
                  {composerModel.bundled && (
                    <span className="font-normal text-ink-muted">overtrain-v4 · SFT v12</span>
                  )}
                  <ChevronDown className="h-3 w-3 text-ink-subtle" />
                </button>

                {modelMenuOpen && (() => {
                  const q = modelSearch.trim().toLowerCase();
                  const filteredModels = enabledModels.filter((m) => {
                    if (!q) return true;
                    return (
                      m.name.toLowerCase().includes(q) ||
                      m.subtitle.toLowerCase().includes(q) ||
                      (m.model_id ?? "").toLowerCase().includes(q) ||
                      (m.base_url ?? "").toLowerCase().includes(q)
                    );
                  });
                  const groups = groupModelsByProvider(filteredModels);
                  return (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => {
                        setModelMenuOpen(false);
                        setModelSearch("");
                      }}
                    />
                    <div className="absolute bottom-9 left-0 z-30 flex max-h-96 w-72 flex-col rounded-xl border border-line bg-card p-1.5 shadow-xl">
                      <div className="px-2.5 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                        {selectedEntry
                          ? `Model for ${selectedEntry.member.name}`
                          : "Default Organization Model"}
                      </div>
                      <div className="relative mb-1.5 px-0.5 pt-0.5">
                        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-subtle" />
                        <input
                          autoFocus
                          value={modelSearch}
                          onChange={(e) => setModelSearch(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              setModelMenuOpen(false);
                              setModelSearch("");
                            }
                          }}
                          placeholder="Search models…"
                          className="w-full rounded-lg border border-line bg-canvas py-1.5 pl-8 pr-7 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                        />
                        {modelSearch && (
                          <button
                            type="button"
                            onClick={() => setModelSearch("")}
                            className="absolute right-2 top-2 rounded p-0.5 text-ink-subtle hover:text-ink-strong"
                            aria-label="Clear model search"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      <div className="max-h-64 overflow-y-auto pr-0.5">
                        {selectedEntry && !q && (
                          <button
                            type="button"
                            onClick={() => {
                              handleUpdateAgentModel(
                                selectedEntry.team.id,
                                selectedEntry.member.id,
                                undefined
                              );
                              setModelMenuOpen(false);
                              setModelSearch("");
                            }}
                            className={`mb-1 flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                              !selectedEntry.member.modelId
                                ? "bg-accent-soft font-medium text-ink-strong"
                                : "text-ink hover:bg-hover"
                            }`}
                          >
                            <span>Use default ({activeModel.name})</span>
                          </button>
                        )}
                        {groups.length === 0 ? (
                          <p className="px-2.5 py-4 text-center text-xs text-ink-subtle">
                            No models match "{modelSearch}".
                          </p>
                        ) : groups.map((group, gi) => {
                          const isCollapsed = !q && !!collapsedProviders[group.provider];
                          return (
                            <div
                              key={group.provider}
                              className={gi > 0 ? "mt-1.5 border-t border-line/60 pt-1.5" : ""}
                            >
                              <button
                                type="button"
                                onClick={() => toggleProviderCollapsed(group.provider)}
                                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[10px] font-semibold uppercase tracking-wider text-ink-subtle transition hover:bg-hover hover:text-ink-strong"
                                aria-expanded={!isCollapsed}
                              >
                                <span className="flex min-w-0 items-center gap-1">
                                  {isCollapsed ? (
                                    <ChevronRight className="h-3 w-3 shrink-0" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3 shrink-0" />
                                  )}
                                  <span className="truncate">{group.provider}</span>
                                </span>
                                <span className="shrink-0 rounded bg-canvas px-1.5 py-0.5 text-[9px] font-medium tabular-nums text-ink-muted">
                                  {group.items.length}
                                </span>
                              </button>
                              {!isCollapsed && group.items.map((m) => {
                                const isSelected = selectedEntry
                                  ? selectedEntry.member.modelId === m.id
                                  : activeModel.id === m.id;
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => {
                                      if (selectedEntry) {
                                        handleUpdateAgentModel(
                                          selectedEntry.team.id,
                                          selectedEntry.member.id,
                                          m.id
                                        );
                                      } else {
                                        onSelectModel(m.id);
                                      }
                                      setModelMenuOpen(false);
                                      setModelSearch("");
                                    }}
                                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition ${
                                      isSelected
                                        ? "bg-accent-soft text-ink-strong"
                                        : "text-ink hover:bg-hover"
                                    }`}
                                  >
                                    {m.bundled ? (
                                      <ElectronLogo className="h-4 w-4 shrink-0" />
                                    ) : m.kind === "local_gguf" ? (
                                      <Cpu className="h-3.5 w-3.5 shrink-0 text-accent" />
                                    ) : (
                                      <Globe className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                                    )}
                                    <div className="min-w-0">
                                      <div className="truncate text-xs font-medium text-ink-strong">
                                        {m.name}
                                      </div>
                                      <div className="truncate text-[10px] text-ink-muted">
                                        {m.subtitle}
                                      </div>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                      <div className="my-1 border-t border-line" />
                      <button
                        type="button"
                        onClick={() => {
                          setModelMenuOpen(false);
                          setModelSearch("");
                          onOpenModels();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-accent transition hover:bg-hover"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add or manage models
                      </button>
                    </div>
                  </>
                  );
                })()}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs capitalize text-ink-muted">
                  <Shield className="h-3.5 w-3.5" />
                  <span>{mode}</span>
                </span>
                <button
                  type="button"
                  className="rounded-lg p-1.5 text-ink-muted transition hover:bg-hover hover:text-ink-strong"
                  aria-label="Voice input"
                >
                  <Mic className="h-4 w-4" />
                </button>
                <button
                  type="submit"
                  disabled={!running && (!topic.trim() || allAgents.length === 0)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-fg shadow-sm transition hover:opacity-90 disabled:opacity-45"
                  aria-label={running ? "Stop" : "Send"}
                >
                  {running ? (
                    <Square className="h-3 w-3 fill-current" />
                  ) : (
                    <ArrowUp className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </form>
        {confirm24x7Modal}
      </div>
    );
  }

  /* -------------------- MANAGE ORG -------------------- */
  return (
    <div className="flex-1 overflow-y-auto px-8 py-7">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubView("chat")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink-strong hover:border-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Chat
          </button>
          <span className="text-xs text-ink-muted">Manage Organization</span>
        </div>

        {/* Basic Org Details */}
        <section className="rounded-2xl border border-line bg-card/85 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  pickAvatarImage((url) =>
                    onUpdateOrg((org) => ({ ...org, avatar: url }))
                  )
                }
                title="Change organization image"
                className="group relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-accent-soft text-accent transition hover:border-accent"
              >
                {organization.avatar ? (
                  <img
                    src={organization.avatar}
                    alt={organization.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Building2 className="h-5 w-5" />
                )}
                <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
                  <Camera className="h-4 w-4 text-white" />
                </span>
              </button>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                  Organization Name
                </div>
                <input
                  value={organization.name}
                  onChange={(e) => onUpdateOrg((org) => ({ ...org, name: e.target.value }))}
                  aria-label="Organization name"
                  className="bg-transparent text-lg font-bold text-ink-strong focus:outline-none"
                />
                <div className="text-[11px] text-ink-muted">
                  {teams.length} teams · {allAgents.length} agents
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={isLive24x7}
                onClick={() =>
                  isLive24x7
                    ? onUpdateOrg((org) => ({ ...org, active: false }))
                    : setConfirm24x7Open(true)
                }
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  isLive24x7
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-500"
                    : "border-line bg-canvas text-ink-muted"
                }`}
                title="Toggle 24×7 autonomous mode (off by default to prevent unintended token usage)"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isLive24x7 ? "animate-pulse bg-amber-500" : "bg-ink-subtle"
                  }`}
                />
                <span>{isLive24x7 ? "24×7 ON" : "24×7 OFF"}</span>
              </button>

              <select
                value={heartbeatMinutes}
                onChange={(e) =>
                  onUpdateOrg((org) => ({
                    ...org,
                    heartbeatMinutes: Number(e.target.value),
                  }))
                }
                aria-label="24x7 heartbeat interval"
                className="rounded-xl border border-line bg-canvas px-2.5 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
              >
                {[1, 5, 15, 30, 60].map((min) => (
                  <option key={min} value={min}>
                    Every {min}m
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={running}
                onClick={() => {
                  setSubView("chat");
                  void runAutonomousCycle();
                }}
                className="rounded-xl border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink-strong transition hover:border-accent hover:text-accent disabled:opacity-45"
              >
                {running ? "Running…" : "Run Now"}
              </button>

              {allAgents.length > 0 && (
                <div className="flex items-center gap-2 rounded-xl border border-line bg-canvas px-3 py-2">
                  {mainEntry?.member.avatar ? (
                    <img
                      src={mainEntry.member.avatar}
                      alt={mainEntry.member.name}
                      className="h-5 w-5 shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    <ElectronLogo className="h-4 w-4 shrink-0" />
                  )}
                  <div>
                    <div className="text-[10px] font-medium text-ink-subtle">Main Agent (undeletable)</div>
                    <div className="text-xs font-semibold text-ink-strong">
                      {mainEntry?.member.name ?? "Electron"} · {mainEntry?.member.role ?? "Main Agent · CEO"}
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
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Main Agent Permissions */}
        <section className="space-y-3 rounded-2xl border border-line bg-card/85 p-5 shadow-sm">
          <div>
            <h2 className="text-sm font-semibold text-ink-strong">
              {mainEntry?.member.name ?? "Electron"} Permissions
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Control what the main agent can do automatically inside {organization.name}. It can be renamed and given a custom image, but cannot be deleted.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["communicateWithAgents", "Communicate with agents", "Message and coordinate across all teams"],
                ["distributeWork", "Distribute work", "Break down tasks and delegate to agents"],
                ["runAutomations", "Run automations continuously", "Keep scheduled or ongoing automations active"],
                ["addTeams", "Add teams", "Create new teams inside the organization"],
                ["addAgents", "Add agents", "Create new agents when needed for a goal"],
                ["deleteTeamsOrAgents", "Delete teams / agents", "Remove inactive teams or non-main agents"],
              ] as Array<[keyof MainAgentPermissions, string, string]>
            ).map(([key, title, desc]) => {
              const enabled = mainPermissions[key];
              return (
                <div
                  key={key}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink-strong">{title}</div>
                    <div className="text-[11px] text-ink-muted">{desc}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    onClick={() => handleToggleMainPerm(key)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      enabled ? "bg-accent" : "bg-line"
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        enabled ? "translate-x-[18px]" : "translate-x-[3px]"
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Teams Grid + Add Card */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-ink-strong">Teams</h2>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teams.map((t) => (
              <div
                key={t.id}
                className="flex flex-col justify-between rounded-xl border border-line bg-card/80 p-4 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {t.avatar ? (
                        <img
                          src={t.avatar}
                          alt={t.name}
                          className="h-6 w-6 rounded-md object-cover border border-line"
                        />
                      ) : (
                        <Users className="h-4 w-4 text-accent" />
                      )}
                      <h3 className="text-sm font-semibold text-ink-strong">{t.name}</h3>
                    </div>
                    {teams.length > 1 && !t.members.some(isLockedAgent) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTeam(t.id)}
                        className="rounded p-1 text-ink-subtle hover:bg-hover hover:text-red-600"
                        title={`Delete ${t.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-ink-muted">
                    {t.members.length} {t.members.length === 1 ? "agent" : "agents"}
                    {t.members.length > 0 && ` · ${t.members.map((m) => m.name).join(", ")}`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onSelectTeam(t.id);
                    setModalTeamId(t.id);
                  }}
                  className="mt-4 w-full rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong transition hover:border-accent hover:text-accent"
                >
                  Manage Team
                </button>
              </div>
            ))}

            {/* + Add Team Card */}
            <button
              type="button"
              onClick={() => setShowPresetPicker(true)}
              className="flex min-h-[120px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line bg-canvas/50 p-4 text-xs font-medium text-ink-muted transition hover:border-accent hover:text-accent"
            >
              <Plus className="h-6 w-6" />
              <span>Add Team</span>
            </button>
          </div>
        </section>
      </div>

      {/* -------------------- ADD TEAM POPUP MODAL -------------------- */}
      {showPresetPicker && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={() => setShowPresetPicker(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-line bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-2">
              <div>
                <h4 className="text-base font-semibold text-ink-strong">Add Team</h4>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Choose a preset team or start with a blank team.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPresetPicker(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {TEAM_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleAddPresetTeam(p.id)}
                  className="flex flex-col items-start rounded-xl border border-line bg-canvas p-3 text-left transition hover:border-accent hover:bg-hover"
                >
                  <span className="text-xs font-semibold text-ink-strong">+ {p.name}</span>
                  <span className="mt-0.5 text-[10px] text-ink-muted">
                    {p.members.length} agents · {p.members.map((m) => m.name).join(", ")}
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={handleAddBlankTeam}
                className="flex flex-col items-start rounded-xl border border-dashed border-line bg-canvas/50 p-3 text-left transition hover:border-accent hover:bg-hover sm:col-span-2"
              >
                <span className="text-xs font-semibold text-ink-strong">+ Blank Team</span>
                <span className="mt-0.5 text-[10px] text-ink-muted">
                  Start empty and add custom agents
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isLive24x7 && (
        <div className="mx-auto mb-0 w-full max-w-4xl px-0 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-ink-strong">
            <span>
              <strong className="text-amber-500">24×7 Active</strong> — calling{" "}
              <strong>{resolveAgentModel(mainEntry?.member).name}</strong> every{" "}
              <strong>{heartbeatMinutes}m</strong> (next in{" "}
              <span className="font-mono">{formatCountdown(nextRunSec)}</span> · {cyclesRun} cycles run
              {lastCycleAt ? ` · last ${lastCycleAt}` : ""}). This uses API tokens / local compute.
            </span>
          </div>
        </div>
      )}

      {confirm24x7Modal}

      {/* -------------------- MANAGE TEAM POPUP MODAL -------------------- */}
      {modalTeam && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setModalTeamId(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    pickAvatarImage((url) =>
                      onUpdateOrg((org) => ({
                        ...org,
                        teams: org.teams.map((t) =>
                          t.id === modalTeam.id ? { ...t, avatar: url } : t
                        ),
                      }))
                    )
                  }
                  title="Change team image"
                  className="group relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-accent-soft text-accent hover:border-accent"
                >
                  {modalTeam.avatar ? (
                    <img src={modalTeam.avatar} alt={modalTeam.name} className="h-full w-full object-cover" />
                  ) : (
                    <Users className="h-4 w-4" />
                  )}
                  <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
                    <Camera className="h-3 w-3 text-white" />
                  </span>
                </button>
                <input
                  value={modalTeam.name}
                  onChange={(e) =>
                    onUpdateOrg((org) => ({
                      ...org,
                      teams: org.teams.map((t) =>
                        t.id === modalTeam.id ? { ...t, name: e.target.value } : t
                      ),
                    }))
                  }
                  className="bg-transparent text-sm font-bold text-ink-strong focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setModalTeamId(null)}
                className="rounded-lg p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* Connected Teams */}
              {teams.length > 1 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-ink-muted">Connected Teams</div>
                  <div className="flex flex-wrap gap-1.5">
                    {teams
                      .filter((t) => t.id !== modalTeam.id)
                      .map((t) => {
                        const linked = modalTeam.connectedTeams.includes(t.id);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => handleToggleTeamLink(modalTeam.id, t.id)}
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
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
                </div>
              )}

              {/* Existing Agents List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold text-ink-muted">
                    Agents ({modalTeam.members.length})
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAgentName("");
                      setAgentRole("");
                      setAgentGoal("");
                      setAddAgentModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg shadow-sm transition hover:opacity-90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Agent
                  </button>
                </div>
                {modalTeam.members.length === 0 ? (
                  <p className="text-xs text-ink-subtle">No agents yet. Click Add Agent to create one!</p>
                ) : (
                  modalTeam.members.map((m) => {
                    const locked = isLockedAgent(m);
                    return (
                    <div
                      key={m.id}
                      className="space-y-2 rounded-xl border border-line bg-canvas p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              pickAvatarImage((url) =>
                                onUpdateOrg((org) => ({
                                  ...org,
                                  teams: org.teams.map((t) =>
                                    t.id === modalTeam.id
                                      ? {
                                          ...t,
                                          members: t.members.map((x) =>
                                            x.id === m.id ? { ...x, avatar: url } : x
                                          ),
                                        }
                                      : t
                                  ),
                                }))
                              )
                            }
                            title={`Change ${m.name}'s image`}
                            className="group relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-card hover:border-accent"
                          >
                            {m.avatar ? (
                              <img src={m.avatar} alt={m.name} className="h-full w-full object-cover" />
                            ) : locked ? (
                              <ElectronLogo className="h-5 w-5" />
                            ) : (
                              <Users className="h-3.5 w-3.5 text-ink-muted" />
                            )}
                            <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
                              <Camera className="h-3 w-3 text-white" />
                            </span>
                          </button>
                          <div className="min-w-0 flex-1">
                            <input
                              value={m.name}
                              onChange={(e) =>
                                handleUpdateAgentName(modalTeam.id, m.id, e.target.value)
                              }
                              aria-label="Agent name"
                              className="w-36 bg-transparent text-xs font-semibold text-ink-strong focus:border-b focus:border-accent focus:outline-none"
                            />
                            <span className="ml-1 text-[11px] text-accent">· {m.role}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {locked ? (
                            <span className="rounded-full border border-accent/40 bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
                              Main · Undeletable
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleAgent(modalTeam.id, m.id)}
                                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                  m.enabled ? "bg-accent-soft text-accent" : "bg-line/70 text-ink-muted"
                                }`}
                              >
                                {m.enabled ? "Active" : "Paused"}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteAgent(modalTeam.id, m.id)}
                                className="rounded p-1 text-ink-subtle hover:bg-hover hover:text-red-600"
                                aria-label={`Remove ${m.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-medium text-ink-subtle">Model</span>
                        <select
                          value={m.modelId ?? ""}
                          onChange={(e) =>
                            handleUpdateAgentModel(
                              modalTeam.id,
                              m.id,
                              e.target.value || undefined
                            )
                          }
                          className="max-w-[240px] rounded-lg border border-line bg-card px-2 py-1 text-[11px] text-ink-strong focus:border-accent focus:outline-none"
                        >
                          <option value="">Default ({activeModel.name})</option>
                          {enabledModels.map((mod) => (
                            <option key={mod.id} value={mod.id}>
                              {mod.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        value={m.goal}
                        onChange={(e) =>
                          handleUpdateAgentGoal(modalTeam.id, m.id, e.target.value)
                        }
                        className="w-full resize-none rounded-lg border border-line bg-card px-2.5 py-1.5 text-[11px] text-ink focus:border-accent focus:outline-none"
                      />
                    </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end border-t border-line px-5 py-3">
              <button
                type="button"
                onClick={() => setModalTeamId(null)}
                className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-accent-fg"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* -------------------- ADD AGENT POPUP MODAL -------------------- */}
      {modalTeam && addAgentModalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={() => setAddAgentModalOpen(false)}
        >
          <form
            onSubmit={handleAddAgent}
            className="w-full max-w-md space-y-3 rounded-2xl border border-line bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-base font-semibold text-ink-strong">Add Agent</h4>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Add a new agent to <strong className="text-ink-strong">{modalTeam.name}</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddAgentModalOpen(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-hover hover:text-ink-strong"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-strong">Name</label>
                <input
                  autoFocus
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  placeholder="e.g. Devon"
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-strong">Role</label>
                <input
                  value={agentRole}
                  onChange={(e) => setAgentRole(e.target.value)}
                  placeholder="e.g. QA Engineer"
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-strong">
                  Instructions
                </label>
                <textarea
                  rows={3}
                  value={agentGoal}
                  onChange={(e) => setAgentGoal(e.target.value)}
                  placeholder="What this agent should do…"
                  className="w-full resize-none rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-strong focus:border-accent focus:outline-none"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAddAgentModalOpen(false)}
                className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-strong hover:bg-hover"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-fg shadow-sm transition hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Agent
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
