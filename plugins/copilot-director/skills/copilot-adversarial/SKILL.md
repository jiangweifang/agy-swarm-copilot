---
name: copilot-adversarial
description: >-
  Run a read-only adversarial design review with GitHub Copilot via
  delegate_to_copilot that challenges assumptions, architectural choices, and
  real-world failure modes. Use when the user invokes /copilot-adversarial or
  asks Copilot to stress-test, challenge, or poke holes in a plan or diff.
---

# Copilot Adversarial Design Review (Read-Only)

Challenge **whether the chosen approach is the right one**—not just a stricter
nitpick over syntax or minor bugs.

## Rules

1. **Strictly review-only**: Omit `allowTools`. Never fix issues, apply
   patches, or modify files.
2. **Adversarial framing**: Instruct Copilot to scrutinize:
   - Hidden assumptions and fragile invariants the design depends on
   - Real-world failure modes: auth/permissions, data loss or corruption,
     rollback/migration safety, race conditions, retries/idempotency,
     error recovery, reliability, and scale
   - Simpler or safer alternative designs that avoid the risk altogether
   - Any specific risk focus the user named (tightened per `copilot-prompting`)
3. **MCP parameters**:
   - `session`: `<project>:adversarial`
   - `workdir`: absolute project path
   - `reviewKind`: `"plan"` (for design/plan review) or `"code"` (for diff review)
   - `pass`: `"initial"`
   - `effort`: `"high"` (or `"max"` for critical architecture changes)
   - `timeoutMs`: `600000`
   - `model`: `"gpt-6-astra"` by default unless the user specifies another model
4. **Output**:
   - Return Copilot's critique **verbatim**—do not weaken the framing, defend
     your own prior design, or absorb the findings silently.
   - When the user decides how to handle the findings, record the outcome with
     `record_review_triage` (including `planBefore`, `planAfter`, and
     `decisionsChanged` for plan reviews).
