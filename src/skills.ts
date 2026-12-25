import uiUxDesign from "../skills/ui-ux-design.md?raw";
import stylingSystems from "../skills/styling-systems.md?raw";
import webUi from "../skills/web-ui.md?raw";
import projectStructure from "../skills/project-structure.md?raw";
import engineeringBestPractices from "../skills/engineering-best-practices.md?raw";
import codingBasics from "../skills/coding-basics.md?raw";
import debugging from "../skills/debugging.md?raw";
import superpowerWorkflow from "../skills/superpower-workflow.md?raw";
import agentTools from "../skills/agent-tools.md?raw";

export type SkillCategory = "Design & UX" | "Architecture & Code" | "Workflow";

export interface BuiltinSkill {
  id: string;
  name: string;
  category: SkillCategory;
  desc: string;
  content: string;
}

export const BUILTIN_SKILLS: BuiltinSkill[] = [
  {
    id: "ui-ux-design",
    name: "UI & UX Design",
    category: "Design & UX",
    desc: "Visual hierarchy, 4/8px spacing, WCAG AA contrast, restrained palette, all UI states.",
    content: uiUxDesign.trim(),
  },
  {
    id: "styling-systems",
    name: "Styling Systems",
    category: "Design & UX",
    desc: "Design tokens, light/dark parity, responsive Flexbox/Grid, fluid clamp(), focus rings.",
    content: stylingSystems.trim(),
  },
  {
    id: "web-ui",
    name: "Web UI Basics",
    category: "Design & UX",
    desc: "Semantic HTML5, accessible controls, clean responsive layouts.",
    content: webUi.trim(),
  },
  {
    id: "project-structure",
    name: "Project File Structure",
    category: "Architecture & Code",
    desc: "Feature-first folders, thin entrypoints, single-responsibility files, clean naming.",
    content: projectStructure.trim(),
  },
  {
    id: "engineering-best-practices",
    name: "Engineering Best Practices",
    category: "Architecture & Code",
    desc: "Strict typing, minimal diffs, reuse helpers, error handling, verify builds.",
    content: engineeringBestPractices.trim(),
  },
  {
    id: "coding-basics",
    name: "Coding Basics",
    category: "Architecture & Code",
    desc: "Read before editing, targeted edit_file patches, verify tests.",
    content: codingBasics.trim(),
  },
  {
    id: "debugging",
    name: "Debugging",
    category: "Architecture & Code",
    desc: "Inspect exact errors first, smallest safe root-cause fix.",
    content: debugging.trim(),
  },
  {
    id: "superpower-workflow",
    name: "Superpower Workflow",
    category: "Workflow",
    desc: "Clarify → inspect → plan → build cleanly → verify → summarize concisely.",
    content: superpowerWorkflow.trim(),
  },
  {
    id: "agent-tools",
    name: "Agent Tools",
    category: "Workflow",
    desc: "Compact <tool>{name, args}</tool> JSON calling format.",
    content: agentTools.trim(),
  },
];

export const STORAGE_ENABLED_SKILLS = "eai_harness_enabled_skills_v1";

export function loadEnabledSkillIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_ENABLED_SKILLS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === "string");
    }
  } catch {
    // ignore storage errors
  }
  return BUILTIN_SKILLS.map((s) => s.id);
}

export function saveEnabledSkillIds(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_ENABLED_SKILLS, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

export function buildActiveSkillsPrompt(includeWorkflowTools = true): string {
  const enabled = new Set(loadEnabledSkillIds());
  const selected = BUILTIN_SKILLS.filter((s) => {
    if (!enabled.has(s.id)) return false;
    if (!includeWorkflowTools && s.id === "agent-tools") return false;
    return true;
  });
  if (selected.length === 0) return "";
  return `\n\nActive built-in skills (follow these rules):\n${selected
    .map((s) => s.content)
    .join("\n\n")}`;
}
