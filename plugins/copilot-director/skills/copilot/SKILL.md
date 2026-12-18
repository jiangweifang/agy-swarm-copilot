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

# Copilot Director

Use AGY as a **thin, quota-minimal director** over the `copilot` MCP server
(`call_mcp_tool` with `ServerName: "copilot"`).

## 1. Route by Intent

| Intent | Mode | Key MCP settings |
| --- | --- | --- |
| Check setup / models / sessions | **Status** | `list_copilot_models` and/or `list_copilot_sessions` |
| Review changes / branch diff | **Code Review** | Omit `allowTools`, `reviewKind: "code"`, `effort: "high"`, `episode`. Follow `copilot-review`. |
| Challenge design / 挑刺 | **Adversarial Review** | Omit `allowTools`, `reviewKind: "plan"` or `"code"`, `effort: "high"`, `episode`. Follow `copilot-adversarial`. |
| Fix bug / implement / diagnose | **Task / Rescue** | Shape with `copilot-prompting`. Omit `allowTools` for diagnosis; pass `allowTools` (`"write"` + scoped `shell(...)`), `denyTools`, `timeoutMs: 600000` for edits. |
| Continue / apply top fix | **Resume** | Reuse the **same `session`** name (history is preserved). Reset with `forget_copilot_session` only if switching `workdir` or starting fresh. |
| Parallel modules / `/swarm-copilot` | **Parallel Swarm** | Dispatch distinct `<project>:<role>` sessions in one turn. Follow `swarm-copilot`. |

## 2. Operating Rules

1. **Do not do the work first**: Never bulk-read files, grep the repo, draft a
   step-by-step plan, or run build/test loops in AGY when Copilot can run them.
2. **Model**: Default to `model: "gpt-6-astra"` (skip `list_copilot_models`
   unless the user asks for another model or `gpt-6-astra` errors).
3. **Single-writer sessions & timeouts**: Different `session` names run in
   parallel; concurrent calls to the *same* `session` are rejected. Use
   `timeoutMs: 600000` (10 min; max `1800000`) for write/build/refactor tasks.
4. **Background or isolated worktrees**: Delegate via `copilot-worker`
   (`Workspace: "share"` when concurrent writers would collide on build trees).
5. **Preserve review voice & compact task output**:
   - Present review findings **verbatim** and record completed reviews with
     `record_review_triage` (`attemptId`).
   - Require compact summaries (files, 3–5 bullets, test status, blockers) for
     implementation tasks.
6. **Never silently fall back**: On auth, CLI, or model errors, diagnose or
   report the exact blocker rather than absorbing the work into AGY.
