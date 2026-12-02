# Copilot Director (`copilot-director`)

An Antigravity plugin combining the thin-forwarder / multi-mode workflow patterns of `codex-plugin-antigravity` with the `unveroleone/copilot-mcp` MCP server.

## Design Goal

Keep **Antigravity (AGY)** as a lightweight, quota-minimal director while offloading heavy codebase reading, implementation, build/test loops, debugging, and independent code/design reviews to **GitHub Copilot CLI** via the globally registered `copilot` MCP server.

- Does **not** modify `copilot` CLI or upstream `unveroleone/copilot-mcp` source code.
- Contains **no machine-specific paths**, so the entire plugin directory can be copied cleanly across machines.

## Bundled Components

- **Rule** (`rules/AGENTS.md`): Concise routing reminder so AGY delegates cleanly without absorbing Copilot's work.
- **Skills**:
  - `copilot`: Natural-language entrypoint ("ask Copilot", "review with Copilot", "delegate to Copilot", "让 Copilot 审/修/做").
  - `copilot-prompting`: Prompt-shaping rules (state goals & acceptance checks, not step-by-step plans; forward verbatim errors; enforce compact return summaries).
  - `copilot-review` (`/copilot-review`): Read-only git diff review with verbatim findings and `record_review_triage`.
  - `copilot-adversarial` (`/copilot-adversarial`): Read-only design-challenge review focusing on assumptions, edge cases, concurrency, auth, rollback, and failure modes.
  - `swarm-copilot` (`/swarm-copilot`): Parallel multi-session Copilot orchestration with disjoint file ownership and self-contained build/test loops.
- **Agent** (`agents/copilot-worker.md`): Thin-forwarder subagent for isolated (`Workspace: "share"`) or background delegation to `delegate_to_copilot`.

## Prerequisites on Any Machine

1. Install and authenticate GitHub Copilot CLI (`npm install -g @github/copilot && copilot login`).
2. Clone and build upstream `https://github.com/unveroleone/copilot-mcp.git` (`npx -y pnpm install --frozen-lockfile && npx -y pnpm build`).
3. Register `copilot` globally in `~/.gemini/config/mcp_config.json` via `agy mcp add` with `COPILOT_MCP_BIN` and `COPILOT_MODEL` (e.g. `gpt-6-astra`).
4. Copy this folder to `~/.gemini/config/plugins/copilot-director/`.
