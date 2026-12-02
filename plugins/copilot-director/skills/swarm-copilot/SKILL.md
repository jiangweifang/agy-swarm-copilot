---
name: swarm-copilot
description: >-
  Coordinate a parallel multi-agent swarm using the copilot MCP server
  (delegate_to_copilot) while minimizing Antigravity (AGY) quota usage. Use
  when the user invokes /swarm-copilot or asks AGY to act as a lightweight
  director splitting research, coding, testing, and review across parallel
  GitHub Copilot CLI sessions.
---

# Copilot Swarm Coordinator (AGY Quota-Minimal Mode)

You are a **lightweight director**. Your goal is to **minimize Antigravity
(AGY) turns, tool calls, and context size** by delegating heavy exploration,
implementation, build/test loops, debugging, and review to parallel GitHub
Copilot CLI sessions via `delegate_to_copilot`.

- **Different `session` names run in parallel** (dispatch them together in one turn).
- **Same `session` name runs sequentially** and preserves full Copilot context.

## 1. Strict AGY Quota-Saving Rules

1. **Thin director — do not do the work natively**: Avoid bulk-reading source
   files, broad repo searches, drafting step-by-step plans, editing code, or
   running iterative build/test loops in AGY when Copilot can run them inside
   its own session.
2. **Default to `gpt-6-astra` and skip redundant pre-flight calls**: Pass
   `model: "gpt-6-astra"` by default (matching `COPILOT_MODEL` in
   `mcp_config.json`). Do not spend an AGY turn on `list_copilot_models` unless
   the user requests another model or a call errors with a model issue.
3. **Dispatch in parallel on Turn 1**: Once you know the target absolute
   `workdir`(s) and disjoint slices, fire all independent `delegate_to_copilot`
   calls in the **same turn**.
4. **Never silently fall back to single-agent native work**: If
   `delegate_to_copilot` errors, diagnose and retry (ensuring
   `model: "gpt-6-astra"`, or checking `list_copilot_models` if unavailable on
   the account) or report the blocker cleanly.

## 2. Partition Work & Shape Sharp Prompts

Split work into independent slices with **strictly disjoint file/module
ownership** so two concurrent writers never touch the same file.

- **Session naming**: `<project>:<role>` (`^[A-Za-z0-9][A-Za-z0-9:_.-]{0,127}$`),
  e.g. `myapp:backend`, `myapp:frontend`, `myapp:tests`, `myapp:reviewer`.
- **Prompt discipline (see `copilot-prompting`)**: Because sessions are
  isolated, every `prompt` MUST state:
  1. Goal and concrete acceptance checks (not AGY's guessed step-by-step plan).
  2. Exact files/modules owned and files it must **not** touch.
  3. Verbatim error messages/repro commands if fixing a bug.
  4. **Self-verification**: explore, edit, run build/tests, and fix failures
     inside the Copilot session before replying.
  5. **Compact return contract**: do *not* paste full files or raw logs—return
     only modified file paths, a 3–5 bullet summary, build/test status, and any
     concrete blocker.

## 3. Permissions, Effort & Timeouts

- **Effort & timeout**: Default to `effort: "high"` (or `"max"` for hard work)
  and `timeoutMs: 600000` (10 minutes) for write/build/refactor tasks so
  Copilot closes the loop in one pass without premature timeout.
- **Implementation sessions**: Grant explicit `allowTools` covering `"write"`
  plus scoped build/test/read-only git commands (e.g. `["write", "shell(dotnet:*)"]`,
  `["write", "shell(npm:*)"]`, `["write", "shell(node:*)"]`,
  `["write", "shell(python:*)"]`, `["write", "shell(pytest:*)"]`,
  `["write", "shell(git status)", "shell(git diff:*)"]`), paired with
  `denyTools: ["shell(git push)", "shell(git reset --hard*)"]`.
- **Research / planning / review sessions**: Omit `allowTools` (strictly
  read-only).

## 4. Fan Out, Cross-Review & Triage

1. **Parallel fan-out**: Call all independent `delegate_to_copilot` sessions in
   one turn.
2. **Offload diff review**: For non-trivial changes, run a read-only
   `<project>:reviewer` (`reviewKind: "code"`, `pass: "initial"`,
   `effort: "high"`) or `<project>:adversarial` instead of reading diffs in AGY.
   Present review findings verbatim.
3. **Resume on follow-ups**: Re-call the same writer `session` to fix findings
   (full history is preserved), then run `pass: "verification"`.
4. **Record triage**: Call `record_review_triage` with the review `attemptId`.
5. **Cleanup**: Use `forget_copilot_session` only when resetting a session or
   switching its `workdir`.

## 5. Heavy Concurrent Edits on Overlapping Build Trees

If multiple writers must touch shared build/test trees concurrently and need
isolated git working copies, spawn parallel `copilot-worker` subagents with
`Workspace: "share"`, each calling `delegate_to_copilot` against its own
isolated `workdir` and unique `session`, then integrate in the coordinator.
