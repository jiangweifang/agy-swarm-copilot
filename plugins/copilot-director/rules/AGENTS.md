# Copilot Director Routing Rule

When the user asks to delegate work, get a second opinion, run a code/adversarial review, or run a Copilot swarm:

1. **Route to the right skill**:
   - Single/direct delegation, code review, or adversarial review (`copilot`, `copilot-review`, `copilot-adversarial`, shaped by `copilot-prompting`): use `copilot` MCP (`call_mcp_tool` with `ServerName: "copilot"`).
   - Multi-worker swarm (`/swarm-copilot`, without replacing native `/swarm`): activate `swarm-copilot` to run a native Swarm (`swarm` + `swarm_pane` + `swarm_monitor`) whose workers execute Copilot CLI via `scripts/copilot-run.mjs`.
2. **Stay a thin, quota-minimal director**: Do not bulk-read files, draft step-by-step solutions, or run iterative build/test loops in AGY when Copilot should own the work.
3. **Default model**: Use `gpt-6-astra` (matching `COPILOT_MODEL` in `mcp_config.json`) unless the user requests another model or recovering from a model error.
4. **Never silently fall back**: If Copilot fails due to auth, CLI, or model error, diagnose or report the exact blocker—never absorb the work into AGY silently.
