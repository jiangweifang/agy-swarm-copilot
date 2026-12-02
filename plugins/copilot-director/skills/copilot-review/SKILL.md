---
name: copilot-review
description: >-
  Run a read-only GitHub Copilot code review of local git changes via
  delegate_to_copilot and present Copilot's findings verbatim. Use when the
  user invokes /copilot-review or asks Copilot to review uncommitted changes or
  a branch diff.
---

# Copilot Code Review (Read-Only)

Run an independent, read-only code review through `delegate_to_copilot` without
AGY re-reading every diff line first.

## Rules

1. **Strictly read-only**: Omit `allowTools` completely (or allow only
   read-only git inspection if Copilot cannot read the diff; never grant
   `"write"`). Do not edit files or apply fixes during a review command.
2. **Scope**:
   - Default: review uncommitted working-tree changes (`git status` + `git diff`)
     in the project's absolute `workdir`.
   - If the user names a base branch/commit (e.g. `main`), instruct Copilot to
     review the branch diff against that base ref.
   - If there are no changes in the requested scope, report that directly.
3. **MCP parameters**:
   - `session`: `<project>:reviewer` (reuse for follow-up verification passes)
   - `workdir`: absolute project path
   - `reviewKind`: `"code"`
   - `pass`: `"initial"` (or `"revision"` / `"verification"` on later passes)
   - `effort`: `"high"`
   - `timeoutMs`: `600000` for large diffs
   - `model`: `"gpt-6-astra"` by default unless the user specifies another model
4. **Output & triage**:
   - Present Copilot's review findings **verbatim**—do not soften, summarize
     away specifics, or silently act on findings unless the user asks you to
     fix them next.
   - If the user asks to evaluate or act on the findings afterward, log
     decisions with `record_review_triage` using the returned `attemptId`.
