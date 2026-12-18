# Copilot Director (`copilot-director`)

An Antigravity plugin combining the thin-forwarder / multi-mode workflow patterns of `codex-plugin-antigravity` with `unveroleone/copilot-mcp`, plus native `/swarm`-parity orchestration (`swarm_pane` + `swarm_monitor`) backed by GitHub Copilot CLI.

## Design Goal

Keep **Antigravity (AGY)** as a lightweight, quota-minimal director while offloading heavy codebase reading, implementation, build/test loops, debugging, and independent code/design reviews to **GitHub Copilot**.

- Does **not** modify `copilot` CLI, upstream `unveroleone/copilot-mcp`, or Antigravity's built-in `/swarm`.
- Contains **no machine-specific paths**, so the entire plugin directory can be copied cleanly across machines.

## Bundled Components

- **Rule** (`rules/AGENTS.md`): Concise routing reminder so AGY delegates cleanly without absorbing Copilot's work.
- **Skills**:
  - `copilot`: Natural-language entrypoint ("ask Copilot", "review with Copilot", "delegate to Copilot", "让 Copilot 审/修/做") via `copilot` MCP.
  - `copilot-prompting` (`disable-slash-command: true`): Internal prompt-shaping rules (goals & acceptance checks, verbatim errors, compact return summaries).
  - `copilot-review` (`/copilot-review`): Read-only git diff review with `episode` tracking, verbatim findings, and `record_review_triage`.
  - `copilot-adversarial` (`/copilot-adversarial`): Read-only design-challenge review focusing on assumptions, edge cases, concurrency, auth, rollback, and failure modes.
  - `swarm-copilot` (`/swarm-copilot`): Full native-`/swarm` parity coordinator (`swarm`, `swarm_wait`, `read_board`, `swarm_pane` `plan.json` + screenshots, `swarm_monitor`, `workspace: "share"` landing, `[done]` closeout) where every worker executes Copilot CLI via `scripts/copilot-run.mjs`.
- **Agent** (`agents/copilot-worker.md`): Thin-forwarder subagent for isolated (`Workspace: "share"`) or background delegation (MCP primary, `copilot-run.mjs` fallback).
- **Script** (`scripts/copilot-run.mjs`): Zero-dependency Node.js CLI runner for native Swarm workers (which do not mount MCP), providing persistent `--session-id` mapping, file-based prompt input, and clean JSONL output parsing.

## Prerequisites on Any Machine

1. Install and authenticate GitHub Copilot CLI (`npm install -g @github/copilot && copilot login`).
2. Clone and build upstream `https://github.com/unveroleone/copilot-mcp.git` (`npx -y pnpm install --frozen-lockfile && npx -y pnpm build`).
3. Register `copilot` globally in `~/.gemini/config/mcp_config.json` via `agy mcp add` with `COPILOT_MCP_BIN` and `COPILOT_MODEL` (e.g. `gpt-6-astra`).
4. Copy this folder to `~/.gemini/config/plugins/copilot-director/`.
