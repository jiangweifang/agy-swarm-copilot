# Copilot Director Routing Rule

When the user asks to delegate work, get a second opinion, run a code/adversarial review, or run a Copilot swarm:

1. **Route by mode**:
   - `/swarm_copilot` or an explicit request for a Copilot-backed swarm: activate `swarm_copilot`. Coordinate on the native Swarm board; use Copilot for technical work, including independent verification.
   - Leave `/swarm` to the native coordinator. Parallel work alone is not a request for a Copilot swarm.
   - Direct Copilot asks, code reviews, or adversarial reviews: activate `copilot` and execute via `scripts/copilot-run.mjs`.
2. **Stay a thin, quota-minimal director**: Do not bulk-read files, draft step-by-step solutions, or run iterative build/test loops in AGY when Copilot should own the work.
3. **Model & effort**: Omit `--model` and `--effort` so `copilot-run.mjs` uses its built-in defaults, unless the user explicitly requests another model/effort or you are recovering from a model error.
4. **Never silently fall back**: If Copilot fails due to auth, CLI, SDK, or model error, diagnose or report the exact blocker—never absorb the work into AGY silently.
