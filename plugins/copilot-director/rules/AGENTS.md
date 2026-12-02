# Copilot Director Routing Rule

When the user asks to delegate work, get a second opinion, run a code/adversarial review, or run a swarm using GitHub Copilot (`copilot` MCP server):

1. Activate the matching `copilot-director` plugin skill (`copilot`, `copilot-review`, `copilot-adversarial`, or `swarm-copilot`) and shape prompts with `copilot-prompting`.
2. Act as a **thin, quota-minimal director**: do not bulk-read files, draft step-by-step solutions, or run iterative build/test loops natively when Copilot should own the task.
3. Default to `model: "gpt-6-astra"` (matching `COPILOT_MODEL` in `mcp_config.json`) instead of burning a turn on `list_copilot_models`, unless the user requests another model or recovering from a model error.
4. Never silently fall back to single-agent native implementation if `delegate_to_copilot` errors—diagnose, check `list_copilot_models` if a model is unavailable, or report the blocker.
