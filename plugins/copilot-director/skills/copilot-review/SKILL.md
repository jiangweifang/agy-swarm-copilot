---
name: copilot-review
description: >-
  Run a read-only GitHub Copilot code review of local git changes via
  delegate_to_copilot and present Copilot's findings verbatim. Use when the
  user invokes /copilot-review or asks Copilot to review uncommitted changes or
  a branch diff.
---

# Copilot Code Review (Read-Only)

Run an independent, read-only code review via `delegate_to_copilot` without AGY
reading the diff first.

## Rules

1. **Strictly read-only**: Omit `allowTools` (never grant `"write"`). Do not
   edit files or apply fixes during a review command.
2. **Scope**:
   - Default: uncommitted working-tree changes (`git status` + `git diff`) in
     the absolute `workdir`.
   - If a base branch/commit is named (e.g. `main`), instruct Copilot to review
     the diff against that ref.
   - If there are no changes in scope, report that directly.
3. **MCP parameters**:
   - `session`: `<project>:reviewer` (reuse for follow-up verification passes)
   - `workdir`: absolute project path
   - `reviewKind`: `"code"`
   - `episode`: stable change id (e.g. `"feat-auth"`), shared across `initial`,
     `revision`, `verification`, and `retry` passes
   - `pass`: `"initial"` (or `"revision"` / `"verification"` / `"retry"`)
   - `effort`: `"high"`
   - `timeoutMs`: `600000` for large diffs (max `1800000`)
   - `model`: `"gpt-6-astra"` unless the user specifies another model
   - `author`: omit unless known with certainty
4. **Output & triage**:
   - Present Copilot's findings **verbatim**—do not soften, summarize away
     specifics, or silently fix them unless asked.
   - For completed, non-empty reviews, call `record_review_triage` with the
     returned `attemptId` when the user evaluates or acts on findings (pass
     `findings: []` for a clean review; never call on failed/empty attempts).
