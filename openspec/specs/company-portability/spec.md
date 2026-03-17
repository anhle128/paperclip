# Company Portability Specification

## Purpose
Export and import entire companies (org structures, agent configs, skills) as portable packages for sharing and template reuse.

## Requirements

### Requirement: Package Format
A portable package SHALL have exactly one JSON entrypoint: `paperclip.manifest.json`. All other files are markdown with frontmatter. Agent convention: `agents/<slug>/AGENTS.md` (required), `HEARTBEAT.md` and other `.md` files (optional).

### Requirement: Export
Export SHALL include company metadata and/or agents based on selection. Export strips environment-specific paths (cwd, local instruction file paths). Export NEVER includes secret values; secret requirements are reported.

### Requirement: Import
Import SHALL support target modes:
- Create a new company
- Import into an existing company

Import SHALL support collision strategies: `rename`, `skip`, `replace`.
Import SHALL support preview (dry-run) before apply.

### Requirement: Secret Scrubbing
Exported packages SHALL NOT contain any secret values. Secret requirements are documented so the importer can configure them.
