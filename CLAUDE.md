# CLAUDE.md

@AGENTS.md

## Claude Code

- Project skills: `/verify` runs every check CI runs, `/release` walks through
  cutting a version. Use them instead of improvising those steps.
- The `reviewer` subagent (`.claude/agents/reviewer.md`) reviews a diff
  against the rules in AGENTS.md. Use it before handing back a large change.
- Shared permissions are in `.claude/settings.json`. Machine-specific ones go
  in `.claude/settings.local.json`, which is git-ignored.
