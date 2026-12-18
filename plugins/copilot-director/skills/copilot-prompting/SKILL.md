---
name: copilot-prompting
description: >-
  Internal prompt-shaping guidance for forwarding sharp, bounded, quota-minimal
  requests to GitHub Copilot CLI via delegate_to_copilot. Use only to tighten
  prompts before forwarding—never to investigate the repo or draft a solution
  in AGY.
disable-slash-command: true
---

# Shaping a Copilot MCP Prompt

Copilot performs best with a **specific, bounded, verifiable** request. Tighten
the `prompt` before calling `delegate_to_copilot`—do not read code or solve the
problem in AGY first.

## Include

1. **Goal & acceptance check, not steps**: State the desired end state and how to
   verify it (`"unit tests pass"`, `"build succeeds with 0 errors"`), and let
   Copilot inspect the codebase and plan.
2. **Targets & file ownership**: Name exact paths, symbols, or commands the user
   mentioned, plus what Copilot owns vs. must **not** touch.
3. **Verbatim errors**: Forward stack traces, compiler output, or repro commands
   verbatim—never paraphrase.
4. **User constraints**: Preserve every constraint (`"keep public API"`,
   `"no new dependencies"`, `"read-only diagnosis"`).
5. **Self-verification (write tasks)**: Require Copilot to read relevant files,
   edit, run the build/test command, and fix failures before returning.
6. **Return contract**:
   - **Write/debug tasks**: ask for modified file paths, a 3–5 bullet summary,
     verification command + status, and blockers—no full file dumps or raw logs.
   - **Review tasks**: ask for concrete, line-referenced findings; do **not**
     ask Copilot to compress away specifics.

## Keep Out

- AGY's own guessed solution or step-by-step plan.
- Speculative refactors or `"while you're there"` scope creep.
- Vague review asks like `"look for issues"`—tighten into concrete scope
  (uncommitted diff vs. `--base <ref>`) and specific risk questions (concurrency,
  auth, migrations, retries, data loss).
