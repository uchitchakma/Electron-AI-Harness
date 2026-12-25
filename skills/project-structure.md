# Project File Structure
- Organize by feature/responsibility: `src/components/`, `src/hooks/`, `src/lib/`, `src/types/`, `src/styles/`.
- Keep entrypoints (`main`, `App`, `index`) thin; extract reusable UI and logic into focused files.
- One clear responsibility per file; split files before they turn into monoliths.
- Use consistent naming (PascalCase components, camelCase utils, kebab-case assets/docs).
- Colocate related tests/types and keep configs minimal and documented.
