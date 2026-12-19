# Copilot Director (`copilot-director` v2.0.0)

A **zero-MCP** Antigravity plugin powered by the official **`@github/copilot-sdk` (`^1.0.34`)**. Use `/copilot` for direct delegation or `/swarm_copilot` for Copilot workers on the native Swarm board. Native `/swarm` stays independent.

## Design Goal

Keep **Antigravity (AGY)** as a lightweight, quota-minimal director while offloading heavy codebase reading, implementation, build/test loops, debugging, and independent code/design reviews to **GitHub Copilot**.

- **Zero MCP overhead**: Calls `@github/copilot-sdk` directly via `scripts/copilot-run.mjs` -> `dist/cli-runner.js` (no external MCP server or `mcp_config.json` entry required).
- **Scoped permissions**: `--allow-path` restricts file write requests, not shell side effects. Read-only inspection omits `--allow-tool`. Independent test runs grant only the required test command prefixes.
- **Portable**: Contains no machine-specific paths.

## Bundled Components

- **Rule** (`rules/AGENTS.md`): Concise routing rule so AGY delegates cleanly without absorbing Copilot's work.
- **Skills**:
  - `copilot` (`/copilot`): Lightweight direct entrypoint for status (`--list-models`, `--list-sessions`), read-only code review, adversarial design review, bounded implementation (`--allow-tool write`, `--allow-path`), and session resume.
  - [swarm_copilot](skills/swarm_copilot/SKILL.md) (`/swarm_copilot` or an explicit Copilot swarm request): Native board coordination with [worker briefs](skills/swarm_copilot/references/worker-briefs.md) loaded on demand by the coordinator, not a separate command.
- **SDK CLI Engine** (`src/` -> `dist/cli-runner.js`, launched by `scripts/copilot-run.mjs`):
  - Persistent session mapping in `~/.gemini/copilot-director/sessions.json`
  - Permission handler (`src/permissions.ts`) enforcing read-only mode, `--allow-path` directory isolation, and destructive shell deny rules
  - Timeout/abort handling and file attachment support (`--attachment`).

## How the swarm works

The coordinator uses the native `swarm` tool and board without reading
host installation files. Authors default to `inherit` and edit disjoint
files directly in the target checkout without staging or committing unless
requested. Reserve isolated workspaces for explicit isolation or unavoidable
lock conflicts. Land verified changes in the target before retiring workers.
Use the available native monitor and narrator; when `swarm_pane`
replaces the narrator, add one only on request.

Technical members run Copilot in separate sessions. Verifiers start
read-only, independently run explicitly authorized checks on the actual
revision and report defects to the author without receiving the write tool.

Each verifier invocation uses `--swarm-review --quiet`. The final
`SwarmReview:` line distinguishes `PASS` (exit 0), `DEFECTS_FOUND` (3, send
findings to the author immediately), and `BLOCKED` (4, including an unclear
verdict). The native worker posts to the board, not the SDK. Ordinary
`/copilot` calls do not use this flag and retain their existing exit codes.

## Prerequisites on Any Machine

1. **Node.js 20+** (`>=20.19.0`) and **Git**.
2. Authenticated **GitHub Copilot CLI** (`copilot login` — `@github/copilot-sdk` bundles the runtime, and `copilot login` provides authentication).
3. Run `npm install && npm run build` inside `plugins/copilot-director/` (automated by `scripts/install.ps1` and `scripts/install.sh`) and install to `~/.gemini/config/plugins/copilot-director/`.
