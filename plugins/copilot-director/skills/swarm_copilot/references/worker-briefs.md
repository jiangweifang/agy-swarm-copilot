# Copilot execution for native Swarm briefs

Keep the native brief, ownership, verification scope and reporting chain.
Add only the execution details needed for this assignment. Replace placeholders
with actual values or tell the worker how to resolve them in its own workspace.
Include one command for its platform. A new member cannot rely on this file,
the coordinator's conversation or an earlier board post it has not read.
Keep credentials and private data out of public briefs.

## Shared instructions

> You own `<outcome>` in `<worker cwd>` based on `<revision/prerequisites>`.
> See `<#seq or interface contract>`. In scope: `<paths>`. Do not touch
> `<excluded paths>`. Acceptance: `<observable outcomes and checks>`.
> Use `run_command` to invoke GitHub Copilot, not AGY, for technical work.
> Write the bounded prompt to a unique temporary UTF-8 file outside the
> project. Include constraints, dependencies, checks and relevant errors.
> Read the cited posts yourself and supply the relevant facts to Copilot;
> it cannot resolve board references or post to the board for you.
> Use the command below. Keep the same session and workdir for follow-ups;
> never share a session with another worker. Remove your temporary prompt
> when finished. Report to `<next peer>` on the board.

Use the member's actual working directory. Use the coordinator conversation
ID for `<swarm-id>` and the full roster name for `<member>`, including the
number for grouped workers. For technical helpers, pass on the same execution
instructions with their own names and ownership. An AGY fork never means
sharing the parent's Copilot session.
Omit `--model` and `--effort` unless the user specifies Copilot settings or an
approved recovery requires them. For supplied images add `--attachment "<path>"`.

### Base command (read-only until granted specific tools)

Windows PowerShell:

```powershell
node "$env:USERPROFILE\.gemini\config\plugins\copilot-director\scripts\copilot-run.mjs" `
  --session "<swarm-id>:<member>" --workdir "<worker cwd>" --prompt-file "<prompt.txt>"
```

macOS / Linux:

```bash
node "$HOME/.gemini/config/plugins/copilot-director/scripts/copilot-run.mjs" \
  --session "<swarm-id>:<member>" --workdir "<worker cwd>" --prompt-file "<prompt.txt>"
```

### Author additions

Append only the needed arguments to the same command. For example, for a
writer owning `src/parser` and `tests/parser` with an approved `npm test`:

```text
--allow-tool write --allow-path "src/parser" --allow-path "tests/parser" --allow-tool "shell(npm test:*)"
```

Replace the example with actual owned paths and approved command prefixes.
Always pair write access with `--allow-path`. It limits file write requests,
not arbitrary shell effects. Never grant a blanket shell or interpreter.
Specify any authorized local commit or landing commands separately and only
for the assigned owner. If permissions are insufficient, report the blocker.

> Have Copilot implement the slice, inspect the resulting diff and run
> `<targeted, dependent and integration checks>`. Return the revision or
> identifiable diff, paths, each command with its exit code and observed
> result, plus anything not run. For isolated work, include the verified
> local commit. After feedback, fix in the same session and rerun the full
> agreed suite. For landing, check the target base, preserve unrelated work
> and report the integrated revision and fresh combined test results.

For UI changes when the host uses `swarm_pane`, request comparable full-window screenshots
at the same size and theme under the worker's own
`<appData>/brain/<worker-conversation-id>/`. Include each on a separate line:
`Screenshot: <absolute path> | <change in at most 10 words>`.
Skip screenshots for nonvisual work.

### Independent verification

Start with the base command and no `--allow-tool`. For independent tests
use the verifier's **own** Copilot session. Only when explicitly authorized,
append the approved test command prefixes. For example, if `npm test` is
authorized for this project:

```text
--allow-tool "shell(npm test:*)"
```

This permits test execution, not the file write tool. Do not grant the
verifier `--allow-tool write`, a generic shell, commit or landing commands.
Test commands can have side effects; respect workspace restrictions and
explicit read-only requests. If a required check is unavailable or not
authorized, report it as blocked, not independently verified.

> Derive checks from `<requirements>` independently of the author's list.
> Inspect `<revision>` and its dependents. Confirm your workspace contains
> the change before testing; if it does not, coordinate access or wait for
> landing. Through Copilot, exercise the affected behavior as a user would,
> run the relevant suites and check interfaces, failure cases, boundaries
> and cross-slice interactions. Send actionable failures with evidence to
> each owning author by name. Do not fix product code. After fixes, rerun
> the required checks against the updated revision and report actual results.

## Evidence for native board replies

Check the process exit and runner `Exit:` before judging the task result.
Separate runner failures from failed checks. Use the next actor's real name
and actual evidence, not a generic success message:

- Author to reviewer: `@verifier check #<brief> <revision>, <paths>, <command>, exit <code>, <result>, <gaps>`.
- Verifier to owner: `@parser #<result> fails <case> on <revision>: <command>, exit <code>, <observed vs expected>`.
- Blocker: `@coordinator [blocked] #<brief> <step, error without secrets, needed decision>`.
- Final handoff: `@coordinator [done] <revision, outcome, evidence refs, review scope>`.

Follow the native addressing and completion rules. These examples do not
add mandatory handoffs. Distinguish a Copilot runner failure from an AGY
member's quota error: report the former with its non-sensitive diagnostic,
and use the native recovery procedure for the latter.
