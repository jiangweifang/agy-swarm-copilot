---
name: copilot
description: >-
  Delegate coding, debugging, investigation, code review, adversarial design
  review, or parallel multi-session work to GitHub Copilot CLI via the global
  copilot MCP server (delegate_to_copilot) while minimizing Antigravity (AGY)
  quota usage. Activate whenever the user says "use Copilot", "ask Copilot",
  "review with Copilot", "adversarial review with Copilot", "second opinion
  from Copilot", "delegate to Copilot", "让 Copilot 审", "丢给 Copilot 修",
  "让 Copilot 做", or wants Copilot to handle work in the background or in
  parallel.
---

# Copilot Director (Primary Entrypoint)

Use Antigravity as a **thin, quota-minimal director** over the globally
registered `copilot` MCP server (`delegate_to_copilot`, `list_copilot_models`,
`list_copilot_sessions`, `forget_copilot_session`, `record_review_triage`).

## 1. Route by User Intent

| User intent | Mode | Permission & MCP settings |
| --- | --- | --- |
| "Check Copilot setup / models / sessions" | **Status** | Call `list_copilot_models` and/or `list_copilot_sessions`. |
| "Review my changes / review against main" | **Code Review** | Read-only (omit `allowTools`), `reviewKind: "code"`, `effort: "high"`. Follow `copilot-review`. |
| "Challenge this design / adversarial review / 挑刺" | **Adversarial Review** | Read-only (omit `allowTools`), `reviewKind: "plan"` or `"code"`, `effort: "high"`. Follow `copilot-adversarial`. |
| "Fix this bug / implement X / diagnose Y" | **Rescue / Task** | Pass goal + acceptance check (use `copilot-prompting`). Read-only for diagnosis; pass `allowTools` (`"write"` + scoped `shell(...)`) and `timeoutMs: 600000` for edits. |
| "Continue / keep going / apply the top fix" | **Resume** | Reuse the **same `session`** name (Copilot keeps full conversation history). Start fresh only if the user asks or `workdir` changes. |
| "Split into parallel modules / `/swarm-copilot`" | **Parallel Swarm** | Dispatch multiple distinct `<project>:<role>` sessions in the **same turn**. Follow `swarm-copilot`. |

## 2. Core Quota-Minimal Rules

1. **Thin forwarder — do not do the work first**: Do not bulk-read files, grep
   the repo, draft a step-by-step plan, or run build/test loops in AGY when
   Copilot can handle it inside its own session.
2. **Default to `gpt-6-astra` and skip redundant model lookups**: Pass
   `model: "gpt-6-astra"` by default (matching `COPILOT_MODEL` in
   `mcp_config.json`) without spending a turn on `list_copilot_models`, unless
   the user requests another model or `gpt-6-astra` returns an unavailable
   model error.
3. **Long tasks take 1–5+ minutes**: For `--write` / refactor / build-test
   tasks, pass `timeoutMs: 600000` (10 minutes) or higher so Copilot is not
   killed mid-run. For non-blocking work or isolated concurrent git worktrees,
   delegate through the `copilot-worker` subagent (`Workspace: "share"` when
   isolating edits).
4. **Preserve review voice & keep task replies compact**:
   - For **reviews / adversarial reviews**, present Copilot's findings verbatim
     without weakening the critique, re-reviewing natively, or silently editing
     code. Record decisions with `record_review_triage` when an `attemptId` is
     returned.
   - For **implementation tasks**, instruct Copilot to self-verify (build/test
     and fix failures inside its session) and return a compact summary (modified
     files, 3–5 bullet changes, test status, blockers)—no full file dumps.
5. **Never silently fall back**: If `delegate_to_copilot` fails due to auth,
   missing CLI, or model error, diagnose/retry or report the exact error rather
   than silently absorbing all work into AGY.
