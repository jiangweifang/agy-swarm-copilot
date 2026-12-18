---
name: copilot-adversarial
description: >-
  Run a read-only adversarial design review with GitHub Copilot via
  delegate_to_copilot that challenges assumptions, architectural choices, and
  real-world failure modes. Use when the user invokes /copilot-adversarial or
  asks Copilot to stress-test, challenge, or poke holes in a plan or diff.
---

# Copilot Adversarial Design Review (Read-Only)

Challenge **whether the chosen approach is right**—not minor syntax nits.

## Rules

1. **Strictly review-only**: Omit `allowTools`. Never apply patches or edit files.
2. **Adversarial framing**: Instruct Copilot to scrutinize:
   - Hidden assumptions and fragile invariants
   - Real-world failure modes: auth/permissions, data loss or corruption,
     rollback/migration safety, race conditions, retries/idempotency, error
     recovery, and scale
   - Simpler or safer alternative designs that avoid the risk altogether
   - Any specific risk focus the user named (tightened per `copilot-prompting`)
3. **MCP parameters**:
   - `session`: `<project>:adversarial`
   - `workdir`: absolute project path
   - `reviewKind`: `"plan"` (design/plan) or `"code"` (diff)
   - `episode`: stable change id shared across passes
   - `pass`: `"initial"` (or `"revision"` / `"verification"` / `"retry"`)
   - `effort`: `"high"` (or `"max"` for critical architecture)
   - `timeoutMs`: `600000` (max `1800000`)
   - `model`: `"gpt-6-astra"` unless the user specifies another model
4. **Output & triage**:
   - Return Copilot's critique **verbatim**—do not weaken the framing, defend
     your prior design, or absorb findings silently.
   - Once the user decides how to handle findings, call `record_review_triage`
     with `attemptId` (for plan reviews, include `planBefore`, `planAfter`, and
     `decisionsChanged`; pass `findings: []` if clean; skip on failed/empty
     attempts).
