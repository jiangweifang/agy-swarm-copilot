# Copilot Director (`copilot-director` v2.0.0)

A minimal, **zero-MCP** Antigravity plugin powered directly by the official **`@github/copilot-sdk` (`^1.0.34`)**, providing both lightweight direct Copilot delegation (`/copilot`) and native `/swarm`-parity orchestration (`/swarm-copilot`) with runtime `--allow-path` write hard-isolation.

## Design Goal

Keep **Antigravity (AGY)** as a lightweight, quota-minimal director while offloading heavy codebase reading, implementation, build/test loops, debugging, and independent code/design reviews to **GitHub Copilot**.

- **Zero MCP overhead**: Calls `@github/copilot-sdk` directly via `scripts/copilot-run.mjs` -> `dist/cli-runner.js` (no third-party `copilot-mcp` server or `mcp_config.json` entry required).
- **Runtime `--allow-path` hard-isolation**: Writer workers can be constrained to owned directories at runtime; read-only reviews/verifiers omit `--allow-tool` and cannot mutate files.
- **Portable**: Contains no machine-specific paths.

## Bundled Components

- **Rule** (`rules/AGENTS.md`): Concise routing rule so AGY delegates cleanly without absorbing Copilot's work.
- **Skills**:
  - `copilot` (`/copilot`): Lightweight direct entrypoint for status (`--list-models`, `--list-sessions`), read-only code review, adversarial design review, bounded implementation (`--allow-tool write`, `--allow-path`), and session resume.
  - `swarm-copilot` (`/swarm-copilot`): Full native-`/swarm` parity coordinator (`swarm`, `swarm_wait`, `read_board`, `swarm_pane` `plan.json` + screenshots, `swarm_monitor`, `workspace: "share"` landing, `[done]` closeout) where every worker executes Copilot via `scripts/copilot-run.mjs` with `--allow-path` isolation.
- **SDK CLI Engine** (`src/` -> `dist/cli-runner.js`, launched by `scripts/copilot-run.mjs`):
  - Persistent session mapping in `~/.gemini/copilot-director/sessions.json`
  - Permission handler (`src/permissions.ts`) enforcing read-only mode, `--allow-path` directory isolation, and destructive shell deny rules
  - Timeout/abort handling and file attachment support (`--attachment`).

## Prerequisites on Any Machine

1. **Node.js 20+** (`>=20.19.0`) and **Git**.
2. Authenticated **GitHub Copilot CLI** (`copilot login` — `@github/copilot-sdk` bundles the runtime, and `copilot login` provides authentication).
3. Run `npm install && npm run build` inside `plugins/copilot-director/` (automated by `scripts/install.ps1` and `scripts/install.sh`) and install to `~/.gemini/config/plugins/copilot-director/`.
