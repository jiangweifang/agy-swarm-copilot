---
name: copilot
description: >-
  Delegate coding, debugging, investigation, read-only code review, and
  adversarial design review to GitHub Copilot via the zero-MCP
  @github/copilot-sdk runner (scripts/copilot-run.mjs) while minimizing
  Antigravity (AGY) quota usage. Activate whenever the user says "use Copilot",
  "ask Copilot", "review with Copilot", "adversarial review with Copilot",
  "second opinion from Copilot", "delegate to Copilot", "have Copilot fix this",
  or otherwise wants Copilot to handle work directly.
---

# Copilot Director (Zero-MCP `@github/copilot-sdk`)

Use AGY as a **thin, quota-minimal director** over `scripts/copilot-run.mjs` (backed by `@github/copilot-sdk`):

- Windows: `node "$env:USERPROFILE\.gemini\config\plugins\copilot-director\scripts\copilot-run.mjs"`
- macOS / Linux: `node "$HOME/.gemini/config/plugins/copilot-director/scripts/copilot-run.mjs"`

## 1. Route by Intent

| Intent | Mode | Key CLI Flags |
| --- | --- | --- |
| Check models / sessions | **Status** | `--list-models` or `--list-sessions` |
| Review changes / branch diff | **Code Review (Read-Only)** | **Omit `--allow-tool`**, `--session "<project>:review"`. Present findings **verbatim**. |
| Challenge or critique design | **Adversarial Review (Read-Only)** | **Omit `--allow-tool`**, `--session "<project>:adversarial"`. Probe assumptions, edge cases, concurrency, auth, rollback, and failure modes. Present findings **verbatim**. |
| Fix bug / implement / diagnose | **Bounded Task / Rescue** | Write prompt (goal, owned/off-limits paths, verbatim errors, acceptance checks) to a temp file and pass `--prompt-file "<prompt.txt>"`. Omit `--allow-tool` for diagnosis; pass `--allow-tool write`, scoped `--allow-tool "shell(<cmd>:*)"`, optional `--allow-path "<dir>"`, `--timeout-ms 600000`, and optional `--attachment <path>` for edits. |
| Continue / apply top fix | **Resume** | Reuse the **same `--session`** name (history is persisted per `workdir`). Pass `--reset-session` or `--forget-session <name>` when switching `workdir` or starting fresh. |
| `/swarm_copilot` or an explicit Copilot swarm request | **Parallel Swarm** | Hand off to `swarm_copilot`. Leave `/swarm` and generic parallel requests alone. |

## 2. Operating Rules

1. **Do not do the work first**: Never bulk-read files, grep the repo, draft a step-by-step plan, or run build/test loops in AGY when Copilot can run them.
2. **Model & effort**: Omit `--model` and `--effort` so `copilot-run.mjs` uses its built-in defaults (skip `--list-models` unless the user asks for another model or the default model errors).
3. **Read-only by default**: Omitting `--allow-tool` enforces runtime read-only mode (approves reads and read-only `git status/diff/log/show`, hard-rejects writes and mutating shell commands).
4. **Runtime write isolation**: For bounded edits, pass `--allow-path "<owned-dir>"` (repeatable) so out-of-scope writes are hard-rejected at runtime.
5. **Preserve review voice & compact task output**:
   - Present code review and adversarial review findings **verbatim** without softening or rewriting.
   - Require compact summaries (files modified, 3–5 bullets, test status, blockers) for implementation tasks.
6. **Never silently fall back**: On auth (`copilot login`), CLI, SDK, or model errors, diagnose or report the exact blocker rather than absorbing the work into AGY.
