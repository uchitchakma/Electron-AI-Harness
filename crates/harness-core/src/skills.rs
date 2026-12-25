use std::path::Path;

/// A local skill or lesson file loaded from `<workspace>/.electron/`.
#[derive(Debug, Clone)]
pub struct SkillDoc {
    pub name: String,
    pub content: String,
}

/// Built-in lightweight skills bundled with Electron AI Harness (small-model friendly).
pub fn builtin_skills() -> Vec<SkillDoc> {
    vec![
        SkillDoc {
            name: "coding-basics".into(),
            content: include_str!("../../../skills/coding-basics.md").trim().into(),
        },
        SkillDoc {
            name: "web-ui".into(),
            content: include_str!("../../../skills/web-ui.md").trim().into(),
        },
        SkillDoc {
            name: "ui-ux-design".into(),
            content: include_str!("../../../skills/ui-ux-design.md").trim().into(),
        },
        SkillDoc {
            name: "styling-systems".into(),
            content: include_str!("../../../skills/styling-systems.md").trim().into(),
        },
        SkillDoc {
            name: "project-structure".into(),
            content: include_str!("../../../skills/project-structure.md").trim().into(),
        },
        SkillDoc {
            name: "engineering-best-practices".into(),
            content: include_str!("../../../skills/engineering-best-practices.md").trim().into(),
        },
        SkillDoc {
            name: "superpower-workflow".into(),
            content: include_str!("../../../skills/superpower-workflow.md").trim().into(),
        },
        SkillDoc {
            name: "debugging".into(),
            content: include_str!("../../../skills/debugging.md").trim().into(),
        },
        SkillDoc {
            name: "agent-tools".into(),
            content: include_str!("../../../skills/agent-tools.md").trim().into(),
        },
    ]
}

/// Loads markdown skills from `<workspace>/.electron/skills/*.md` and optional
/// `<workspace>/.electron/lessons.md`, plus optional built-in skills if budget permits.
pub fn load_workspace_context(workspace_root: &Path, max_chars: usize) -> Option<String> {
    let base = workspace_root.join(".electron");
    let mut parts: Vec<String> = Vec::new();
    let mut used = 0usize;

    // 1. Lessons (highest priority: corrections user already taught the harness)
    let lessons_path = base.join("lessons.md");
    if let Ok(raw) = std::fs::read_to_string(&lessons_path) {
        let trimmed = raw.trim();
        if !trimmed.is_empty() && used < max_chars {
            let chunk = truncate_chars(trimmed, max_chars.saturating_sub(used));
            parts.push(format!("[lessons]\n{chunk}"));
            used += chunk.len();
        }
    }

    // 2. Skills (*.md sorted by filename)
    let skills_dir = base.join("skills");
    if let Ok(entries) = std::fs::read_dir(&skills_dir) {
        let mut docs: Vec<SkillDoc> = entries
            .filter_map(Result::ok)
            .filter(|e| e.path().extension().and_then(|s| s.to_str()) == Some("md"))
            .filter_map(|e| {
                let p = e.path();
                let name = p.file_stem()?.to_string_lossy().to_string();
                let content = std::fs::read_to_string(&p).ok()?;
                let trimmed = content.trim().to_string();
                if trimmed.is_empty() {
                    None
                } else {
                    Some(SkillDoc { name, content: trimmed })
                }
            })
            .collect();
        docs.sort_by(|a, b| a.name.cmp(&b.name));

        for doc in docs {
            if used >= max_chars {
                break;
            }
            let remaining = max_chars.saturating_sub(used);
            if remaining < 32 {
                break;
            }
            let chunk = truncate_chars(&doc.content, remaining);
            parts.push(format!("[skill: {}]\n{chunk}", doc.name));
            used += chunk.len();
        }
    }

    if parts.is_empty() {
        None
    } else {
        Some(parts.join("\n\n"))
    }
}

fn truncate_chars(s: &str, max_chars: usize) -> String {
    if s.chars().count() <= max_chars {
        s.to_string()
    } else {
        let mut out: String = s.chars().take(max_chars.saturating_sub(1)).collect();
        out.push('…');
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loads_lessons_and_skills_within_budget() {
        let dir = std::env::temp_dir().join(format!("eai-skills-{}", uuid::Uuid::new_v4()));
        let skills_dir = dir.join(".electron").join("skills");
        std::fs::create_dir_all(&skills_dir).unwrap();
        std::fs::write(dir.join(".electron/lessons.md"), "- Always use const over var.").unwrap();
        std::fs::write(skills_dir.join("web.md"), "Use semantic HTML5 tags.").unwrap();

        let ctx = load_workspace_context(&dir, 500).expect("context should load");
        assert!(ctx.contains("[lessons]"));
        assert!(ctx.contains("Always use const over var."));
        assert!(ctx.contains("[skill: web]"));
        assert!(ctx.contains("Use semantic HTML5 tags."));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn returns_none_when_no_electron_dir() {
        let dir = std::env::temp_dir().join(format!("eai-empty-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        assert!(load_workspace_context(&dir, 500).is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn builtin_skills_are_embedded_and_compact() {
        let skills = builtin_skills();
        assert_eq!(skills.len(), 9);
        for s in skills {
            assert!(!s.content.is_empty());
            assert!(s.content.len() < 600, "skill {} too large for 300M ctx", s.name);
        }
    }
}
