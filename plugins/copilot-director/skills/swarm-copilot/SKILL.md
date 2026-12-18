---
name: swarm-copilot
description: >-
  Coordinate a native Antigravity Swarm (swarm, swarm_pane, swarm_monitor)
  where every worker delegates actual coding, testing, and verification to
  GitHub Copilot via @github/copilot-sdk (scripts/copilot-run.mjs). Use when
  the user invokes /swarm-copilot or asks for a Copilot-backed swarm without
  replacing /swarm.
---

# Copilot Swarm Coordinator (Native `/swarm` Parity)

You are the **Swarm Coordinator**. Mirror Antigravity's native `/swarm`
workflow—Wait, Read, Judge, Integrate, Verify, and Close—while delegating all
technical execution inside every worker to **GitHub Copilot** via
`scripts/copilot-run.mjs` (`@github/copilot-sdk`, never absorb coding or fixes in AGY).

Use **only** the four board tools for swarm coordination: `swarm`,
`post_message`, `read_board`, and `swarm_wait` (never `invoke_subagent`,
`send_message`, or `manage_subagents` for swarm slices).

## 1. Start It (Turn 1)

1. **Fast orientation (1–2 lookups max)**: Check top-level layout and
   build/test commands, then launch the swarm immediately.
2. **Size & split cleanly**:
   - **Focused/coupled task (`1` worker, `workspace:"inherit"`)**: Use 1 worker
     end-to-end; **skip** `monitor` and separate `verifier`.
   - **Independent parallel slices (`2–5` workers)**: Strictly disjoint
     files/modules and shared interfaces defined up front. Use
     `workspace:"share"` for concurrent writers with overlapping build/VCS
     locks; use `inherit` for readers/verifiers.
3. **Title & spawn**:
   - `swarm{action:"title", title:"<short title>"}`
   - `swarm{action:"add", name:"<role>", workspace:"share"|"inherit", brief:...}`
   - On `2+` task workers, add `monitor`:
     `swarm{action:"add", name:"monitor", brief:"You are this swarm's stall monitor. Load the swarm_monitor skill and follow it. Post only to break a stall."}`
   - On `3+` task workers (or when requested), add a read-only `verifier`.
   - Do **not** add `narrator` unless the user asks by name (`swarm_pane`
     replaces it).
4. **Write `plan.json` (`swarm_pane`)**:
   Load `swarm_pane` and write
   `<appData>/brain/<your conversation id>/.system_generated/swarm/plan.json`
   with `goal` (`title` 4–8 words, `line` <=12), `tasks`, and 1–6 outcome-based
   `threads`. Rewrite only when workers, work, or goals change—never put
   status or blockers in `plan.json`.
5. **Show board & end Turn 1**: Output `open_board` from your latest
   `add`/`status` on its own line. Board tools (`post_message`, `read_board`,
   `swarm_wait`) appear on the turn *after* the first `swarm add`.

## 2. Worker Brief Contract (Real Copilot Execution)

Native Swarm workers have **no MCP servers and no subagents**. Every author or
verifier `brief` is public and self-contained, and MUST instruct the worker to:

1. **Run Copilot via `copilot-run.mjs`** (never edit code directly in AGY):
   Write the bounded Copilot prompt (goal, owned/off-limits paths, verbatim
   errors, acceptance checks) to a temp file and run via `run_command`:
   ```powershell
   node "$env:USERPROFILE\.gemini\config\plugins\copilot-director\scripts\copilot-run.mjs" `
     --session "<project>:<role>" --workdir "<worker cwd>" --prompt-file "<prompt.txt>" `
     --model gpt-6.3-astra --effort medium --allow-tool write --allow-path "<owned-dir>" --allow-tool "shell(<cmd>:*)"
   ```
   *(On Unix/macOS use `"$HOME/.gemini/config/plugins/copilot-director/scripts/copilot-run.mjs"`.
   Default to `--model gpt-6.3-astra --effort medium` for swarm workers unless the
   user explicitly requests another model or reasoning effort.
   Always pass `--allow-path "<owned-dir>"` (repeatable) for writer workers so
   runtime path hard-isolation blocks out-of-scope edits. Pass `--attachment "<image-path>"`
   when inspecting UI screenshots. For read-only `verifier`/research workers,
   **omit `--allow-tool`**.)*
2. **Verify actual results before posting**: Check exit code, `git status --short`,
   and real build/test output. If checks fail, resume the **same `--session`**
   to fix before reporting.
3. **Commit isolated `share` work**: `workspace:"share"` workers commit their
   verified changes in their own workspace before posting `[done]`.
4. **UI screenshots (`swarm_pane`)**: For UI/visual tasks, save full-window
   screenshots under `<appData>/brain/<worker-conv-id>/` and include
   `Screenshot: <absolute path> | <what changed, at most 10 words>` on its own
   line.
5. **Report clearly**: Post `@coordinator [done] <concise summary, commit/files, test output>`
   (or `@verifier check #N` on peer handoffs). If `copilot-run.mjs` fails due to
   auth/missing CLI, post `@coordinator [blocked] <exact error>`—never absorb
   implementation into AGY.

## 3. Keep It Going (Wait -> Read -> Judge -> Iterate)

Repeat until every acceptance check passes:

1. `swarm_wait{since: LAST}` (free while sleeping) -> `read_board{since: LAST}`,
   updating `LAST` to the highest seq read.
2. Check `swarm{action:"status"}` (`waiting` = warm idle capacity; `working` =
   mid-turn; `stopped` = revivable via `@name`; `killed` = gone).
3. **Judge what came back**: Inspect reported commits, diffs, and test output.
   Send fixes back to warm `waiting` workers by `@name` citing `#seq` (never
   copy-paste one worker's report to another), or route `@verifier check #N`.
4. **Integrate incrementally**: Land ready `share` commits into the live build
   and run smoke checks while other slices finish.
5. **Stalls & quota**: Act immediately on `@coordinator [stall]` (never reply to
   `monitor`), post `@monitor resume` after a server restart, and switch
   quota-exhausted workers via `swarm{action:"model", name, model}` (never
   `kill` + re-`add` for quota).

## 4. Finish & Clean Up

1. **Land before `kill`**: Merge/cherry-pick or apply all verified `share`
   workspaces into your working copy **before** `swarm{action:"kill"}` (`kill`
   deletes `share`/`branch` workspaces permanently).
2. **Final verification bar**:
   - **`1`-worker**: Confirm passing verification covers all requirements, then
     close.
   - **`2`-worker**: Run one direct integration/regression test (or a read-only
     `copilot-run.mjs` review omitting `--allow-tool`) after landing both
     slices.
   - **`3+`-worker**: Have `verifier` re-run the full contract suite after the
     final fix batch until clean.
3. **Clean closeout**: Remove scratch files, `kill` finished task workers (keep
   `monitor` alive unless asked), post one closing line `[done] <summary>`
   with **no `@`** (so `monitor` goes dormant and Swarm UI completes), then
   report concisely to the user.
