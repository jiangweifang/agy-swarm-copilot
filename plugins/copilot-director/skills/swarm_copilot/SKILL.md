---
name: swarm_copilot
description: >-
  Use for /swarm_copilot or an explicit request for a Copilot-backed swarm.
  Coordinate GitHub Copilot authors and independent verifiers on the native
  Antigravity Swarm board. Do not intercept /swarm, direct /copilot requests,
  or requests for parallel work alone.
---

# Coordinate a Copilot swarm

You own the outcome and the conversation with the user. Split the work, judge
evidence, resolve dependencies and decide when to land. Keep turns short.
Delegate investigation, edits, builds, tests, integration and technical review
to workers running GitHub Copilot via `scripts/copilot-run.mjs`. Never take
over failed Copilot work in AGY.

Coordinate only through `swarm`, `post_message`, `read_board` and `swarm_wait`.
If `swarm` is unavailable, report the blocker rather than starting a different
kind of agent. Follow the host's actual tool schema; skip unsupported optional
features and tell the user about any resulting limits.

## Start in one turn

1. Check just enough context to define acceptance, ownership and dependencies.
   Load `swarm_pane` if available **before briefing anyone**. Set a short
   `swarm{action:"title", title:"..."}`. Give each independent outcome one
   author, including its research and tests. Keep tightly coupled work with
   one author, even for a small task. Do not cap the team at a fixed size or
   start a separate scouting phase unless the split depends on it.
2. Identify the user's target checkout and agree on disjoint write sets.
   **Default to `workspace:"inherit"`**, including parallel authors editing
   different files. Keep changes visible there. Serialize conflicting builds
   and Git operations; give overlapping edits to a single owner. Do not
   create commits just to hand off work in the target checkout.
   Use `"share"` only for actual concurrent lock conflicts that cannot be
   serialized or when isolation is requested (`"branch"` for a separate
   clone). Check the base and name an integration owner in the target
   checkout. Tell the user which changes will be isolated and when they
   will appear. If isolation fails, serialize safely or report the blocker.
3. When composing technical briefs, read [worker briefs](./references/worker-briefs.md).
   Use `swarm{action:"add", name:"parser", workspace:"inherit", brief:"..."}`.
   For implementation, assign an author **now** with a complete write-enabled
   command, not a read-only investigation or plan. Keep review-only requests
   read-only.
   Use unique, short lowercase role names, not `all` or `coordinator`. Omit `model` to
   inherit the AGY model unless the user or host specifies otherwise. This
   does not select the Copilot SDK model.
4. Add roughly one independent verifier per two to four authors, early enough
   to plan independent checks. For one author, add a verifier if requested or
   independent review is warranted. Assign each verifier a contract, not just
   the authors' test lists. Name the handoff recipient in every brief.
   Include the `--swarm-review --quiet` command and its exit-to-board
   dispatch table from the brief adapter. Require a post for each completed
   review before the verifier takes another slice.
   For isolated work, require the verifier to notify `@coordinator` as
   soon as a slice is ready to land, **before** waiting for combined tests.
5. If `swarm_monitor` is available, add `monitor` even for one author. Tell
   it to load `swarm_monitor` and only intervene on stalls. If `swarm_narrator`
   is available, add `narrator` in the same turn to load it and maintain the
   Overview without posting. When `swarm_pane` replaces the narrator, add
   one only on explicit request. Use `monitor-2`, `narrator-2`, etc. when
   replacing a killed helper; retired names cannot be reused.
   These native helpers are not Copilot task workers. Do not load their
   skills yourself, assign them product work or create duplicate timers.
6. With `swarm_pane`, write the coordinator's
   `<appData>/brain/<conversation-id>/.system_generated/swarm/plan.json`
   after adding members. Use `goal` (4-8 word `title`, `line` up to 12 words),
   `tasks` keyed by member and 1-6 outcome-based `threads` covering the tasks.
   Rewrite only for goal, membership or assignment changes. Status and
   blockers belong on the board. Without pane, skip the plan file.
7. End the turn with the latest `add` or `status` result's nonempty
   `open_board` verbatim on its own line. If no result is in view, request
   `swarm{action:"status"}`. Do the same for progress requests.
   Never invent a link. The three board tools arrive on the turn **after**
   the first `add`; do not wait or post on the creation turn.

## Dispatch and judge

- A brief is public and a fresh worker has no prior conversation. Give it
  the concrete goal, workspace, owned and excluded paths, dependencies,
  Copilot invocation, checks, expected evidence and next recipient. Include
  relevant `#seq` references for history before it joined. Never include
  secrets or assume access to plugin skills, MCP, private messages or subagents.
- From the next turn, catch up with `read_board{since:LAST}`. Start at 0 if
  the cursor is unknown. Page until caught up, advancing `LAST` only to the
  highest sequence actually read, never straight to `head`. Inspect
  `swarm{action:"status"}` and decide who acts next:

  | State | Action |
  | --- | --- |
  | `waiting` | Reuse by name when work is ready. Check for a failed turn before assuming success. |
  | `working` | Let the turn finish. A long build alone is not a stall. |
  | `stopped` | Send a named post to revive it with the next step. |
  | `killed` | Cannot resume. Reassign unfinished work under a new name with context. |

- Use `post_message{text:"@verifier check #12 against #4"}`. Refer to
  results by sequence, not copied reports. Mention only the actor needed
  next; `@all` is for shared decisions, not progress. Peers hand off directly.
  Notify `@coordinator` for final delivery, decisions, blockers or when no
  peer can act. Rebrief affected owners if the user changes direction.
- If all task workers are idle but work remains, dispatch the next step now.
  When ready work has no free owner, add a member. If splitting work itself
  blocks the team, delegate that planning task. Replace a looping member
  only after preserving its work; waiting is not a reason to kill it.
  Otherwise, when nothing needs saying, call `swarm_wait{since:LAST}` and
  read from the same cursor on wake. Use `mentions_only:false` when any
  change matters. Do not poll. A reply to the user already ends the turn.

## Scale only when the host supports it

For multiple independent areas or a large team (more than about eight),
use `swarm{action:"channel", op:"create", channel:"parser", topic:"..."}` before
adding area members with `channels:["parser"]`. Keep area work there and
cross-area decisions and final results in `main`. Everyone sees `main`;
the coordinator, monitor and narrator see all areas. Use
`post_message{channel:"parser", text:"..."}` for area work. Mentions
cross channels: `@#parser` calls that area, `@name` one member, `@all` the
whole swarm. Never use `@#main`. Use `channel` operations `list`,
`subscribe`, `unsubscribe` and `archive` as needed. Point newcomers to
`read_board{channel:"parser"}` for history. Read across channels with
`channel:"*"` when supported; don't advance a global cursor from a filtered
read. Archive completed areas. Without channels, use named posts on one board.

Use `add` with `tasks` for distinct slices or `n` for explicitly requested
copies only when each member still has a unique session and safe ownership.
`@role` wakes the numbered group; `@role-1` only one member. Use `fork`
for relevant warm AGY context, not to share a writable Copilot session.
Only the coordinator sets the title. A member can add and retire its own
helpers and change its own or their model when allowed. Pass the Copilot
contract down to technical helpers; they report to their parent, which
owns integration and cleanup. Retiring a parent does not retire its helpers.
Check for orphaned helpers and preserve their work before cleanup.

## Recover without losing work

- On `@coordinator [stall]`, read the cited posts and address the missing
  decision, failed turn or misdirected result immediately. Do not reply to
  the monitor. After a server restart, post `@monitor resume` using its
  actual member name, restore the cursor and check outstanding assignments.
- For an AGY `[quota]` warning or capacity error, check `swarm{action:"models"}`.
  A failed turn may still appear `waiting`. Wait for
  the affected worker to be `waiting` before `swarm{action:"model", name, model}`.
  Respect user model constraints and report the old and new models. On
  continuation check every affected member, including yourself. If capacity
  returned, wake idle members by name. Never kill and recreate one for quota.
- A Copilot SDK, login, model, permission or timeout error is different.
  Obtain the exact non-sensitive error and resolve or report `[blocked]`.
  Resume the same Copilot session in the same workspace when safe. Do not
  broaden permissions, switch AGY models or declare success to mask the error.
- If a narrator is active, relay only Overview feedback using
  `@narrator user feedback:` (or `@narrator user feedback (default):` for
  all swarms). Keep this marker even for a numbered replacement.
  Preserve the user's wording without triggering other mentions.

## Verify, land and close

1. **Authors run checks through Copilot.** Require the actual change identifier,
   commands, exit codes, results and missing coverage. A successful runner
   exit alone is not a passing test. For requested edits require a real diff
   or new file in the assigned checkout, not just a read, plan or test log.
   If no change was made, resume the author with the missing requirement
   or report the blocker. Isolated authors commit verified work locally
   and identify its base and commit before handoff.
2. **Verifiers check independently through Copilot.** Start read-only.
   Inspect the actual diff, dependents, interfaces, boundaries and failures.
   Exercise user flows and run independently authorized tests on the changed
   revision, including cross-slice regressions. If that revision is not
   visible, arrange access or wait for landing. On `DEFECTS_FOUND` (exit 3)
   immediately post each owner's findings by name with `#seq` citations.
   Do not wait for unrelated reviews. The author resumes its write-enabled
   Copilot session, fixes the defects, reruns checks and returns the updated
   change to the verifier. The verifier rechecks it without editing code.
   `BLOCKED` (exit 4) requires coordinator action, not sign-off.
   If tests are not authorized, request
   author evidence and identify any blocked independent checks explicitly.
   With no verifier, judge author evidence against every acceptance criterion.
3. Check `inherit` changes directly in the target checkout (including new
   files). For each approved isolated change, dispatch the integration owner
   **in the target checkout** to land it via Copilot, one at a time. A local
   commit in a worker checkout is not delivery. Preserve unrelated work;
   report conflicts or missing authorization with the branch and commit.
   Confirm the actual diff or landed commits there, then request combined
   checks on that state. Never push unless requested. Do not close while
   changes are missing or checks are unresolved.
4. Have owners remove their scratch files. Confirm landing before `kill`:
   it permanently removes isolated workspaces. Retire finished task workers
   and remaining task helpers, keeping monitor and narrator unless the user
   asks otherwise. Post one `[done] <summary>` with **no `@`** so monitoring
   can go dormant. Then report the result and verification to the user.
