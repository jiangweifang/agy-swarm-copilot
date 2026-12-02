---
name: copilot-prompting
description: >-
  Internal prompt-shaping guidance for forwarding sharp, bounded, quota-minimal
  requests to GitHub Copilot CLI (GPT-class coding models) via
  delegate_to_copilot. Use only to tighten prompts before forwarding—never to
  investigate the repo or draft a solution in AGY.
---

# Shaping a Copilot MCP Prompt

Copilot coding models perform best with a **specific, bounded, verifiable**
request. Use this skill strictly to tighten the forwarded `prompt` before
calling `delegate_to_copilot`—do not read code or solve the problem yourself.

## What to Include

1. **State the goal and acceptance check, not the steps**: Describe the desired
   end state and how to verify it ("unit tests pass", "endpoint returns 200",
   "build succeeds cleanly"), and let Copilot inspect the codebase and plan.
2. **Name known targets & ownership**: Include exact file paths, modules,
   symbols, or failing commands the user mentioned—and explicitly state what
   files Copilot owns vs. must **not** touch.
3. **Forward errors verbatim**: For bugs, include the exact stack trace, error
   output, or reproduction command verbatim. Do not paraphrase error logs.
4. **Preserve user constraints**: Carry over every constraint ("keep public
   API", "no new dependencies", "backwards compatible", "read-only diagnosis").
5. **Enforce self-verification (for write tasks)**: Instruct Copilot to read
   relevant files, apply edits, run the build/test commands, and fix any
   failures itself before returning.
6. **Enforce compact return format (protects AGY context)**: Explicitly ask
   Copilot **not** to paste full file contents, large diffs, or raw build logs,
   and instead return:
   - Modified file paths
   - 3–5 bullet summary of changes or root cause
   - Verification command and pass/fail status
   - Any concrete blocker or decision needed

## What to Keep Out

- Do **not** inline AGY's own guessed solution or step-by-step implementation
  plan—Copilot reasons better from the real problem and live repository.
- Do **not** add speculative requirements or "while you're there, also refactor"
  scope creep.
- Do **not** strip domain specifics or acceptance criteria just to make the
  prompt shorter.

## For Reviews

- For standard code reviews, specify the exact diff scope (uncommitted working
  tree vs. `--base <ref>`) and keep instructions focused on concrete bugs,
  regressions, security issues, and missing tests.
- For adversarial reviews, tighten any user focus into concrete risk questions
  ("challenge retry/backoff safety", "is the schema migration reversible?",
  "where can concurrent writers race?") rather than a vague "look for issues".
