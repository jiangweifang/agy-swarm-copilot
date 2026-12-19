import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { forgetSession, listModels, listSessions, runTurn } from "./engine.js";

const FALLBACK_MODEL = "gpt-6.3-astra";
const FALLBACK_EFFORT = "medium";
const VALID_EFFORTS = new Set(["none", "minimal", "low", "medium", "high", "xhigh", "max"]);
const FALLBACK_TIMEOUT_MS = 600_000;
const MAX_TIMEOUT_MS = 1_800_000;

export interface DirectorConfig {
  model: string;
  effort: string;
  timeoutMs: number;
}

const DEFAULT_PLUGIN_CONFIG_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "config.json",
);
const DEFAULT_USER_CONFIG_PATH = join(homedir(), ".gemini", "copilot-director", "config.json");

function readConfigFile(filePath: string): Partial<DirectorConfig> {
  if (!existsSync(filePath)) {
    return {};
  }
  const raw = readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Invalid config in ${filePath}: expected a JSON object.`);
  }
  const out: Partial<DirectorConfig> = {};
  if (parsed.model !== undefined) {
    if (typeof parsed.model !== "string" || !parsed.model.trim()) {
      throw new Error(`Invalid "model" in ${filePath}: expected a non-empty string.`);
    }
    out.model = parsed.model.trim();
  }
  if (parsed.effort !== undefined) {
    if (typeof parsed.effort !== "string" || !VALID_EFFORTS.has(parsed.effort.trim().toLowerCase())) {
      throw new Error(
        `Invalid "effort" in ${filePath}: expected one of ${[...VALID_EFFORTS].join(", ")}.`,
      );
    }
    out.effort = parsed.effort.trim().toLowerCase();
  }
  if (parsed.timeoutMs !== undefined) {
    if (
      typeof parsed.timeoutMs !== "number" ||
      !Number.isFinite(parsed.timeoutMs) ||
      parsed.timeoutMs < 1000
    ) {
      throw new Error(`Invalid "timeoutMs" in ${filePath}: expected a number >= 1000.`);
    }
    out.timeoutMs = Math.min(Math.trunc(parsed.timeoutMs), MAX_TIMEOUT_MS);
  }
  return out;
}

export function loadConfig(options?: {
  pluginConfigPath?: string;
  userConfigPath?: string;
}): DirectorConfig {
  const pluginCfg = readConfigFile(options?.pluginConfigPath ?? DEFAULT_PLUGIN_CONFIG_PATH);
  const userCfg = readConfigFile(options?.userConfigPath ?? DEFAULT_USER_CONFIG_PATH);

  return {
    model: userCfg.model || pluginCfg.model || FALLBACK_MODEL,
    effort: userCfg.effort || pluginCfg.effort || FALLBACK_EFFORT,
    timeoutMs: userCfg.timeoutMs ?? pluginCfg.timeoutMs ?? FALLBACK_TIMEOUT_MS,
  };
}

export interface CliOptions {
  session: string;
  workdir: string;
  prompt: string;
  promptFile: string;
  stdin: boolean;
  model: string;
  effort: string;
  allowTools: string[];
  denyTools: string[];
  allowPaths: string[];
  addDirs: string[];
  attachments: string[];
  timeoutMs: number;
  resetSession: boolean;
  listModels: boolean;
  listSessions: boolean;
  forgetSession: string;
  swarmReview: boolean;
  quiet: boolean;
  help: boolean;
}

function printHelp(defaults: DirectorConfig): void {
  console.log(`Usage: node copilot-run.mjs [options]

Options:
  --session <name>         Logical session name (e.g. "app:parser") [default: "default"]
  --workdir <path>         Working directory for Copilot [default: cwd]
  --prompt <text>          Prompt text
  --prompt-file <path>     Read prompt text from UTF-8 file (recommended on Windows)
  --stdin                  Read prompt text from stdin
  --model <name>           Copilot model [default: "${defaults.model}"]
  --effort <level>         Reasoning effort: none|minimal|low|medium|high|xhigh|max [default: "${defaults.effort}"]
  --allow-tool <tool>      Grant tool permission (repeatable; omit for read-only)
  --deny-tool <tool>       Deny tool permission (repeatable)
  --allow-path <path>      Restrict write operations to path(s) (repeatable)
  --add-dir <dir>          Extra accessible directory (repeatable)
  --attachment <path>      Attach a file to the prompt (repeatable)
  --timeout-ms <ms>        Timeout in ms [default: ${defaults.timeoutMs}, max: ${MAX_TIMEOUT_MS}]
  --reset-session          Start a fresh Copilot session UUID for this (workdir, session)
  --list-models            List available Copilot models and exit
  --list-sessions          List Copilot sessions (filtered by --workdir if passed) and exit
  --forget-session <name>  Delete persisted session for (workdir, name) and exit
  --swarm-review           Verifier verdict: PASS (0), DEFECTS_FOUND (3), BLOCKED or unclear (4)
  --quiet                  Suppress live progress logs on stderr
  -h, --help               Show this help`);
}

export function parseArgs(argv: string[], defaults: DirectorConfig = loadConfig()): CliOptions {
  const opts: CliOptions = {
    session: "default",
    workdir: process.cwd(),
    prompt: "",
    promptFile: "",
    stdin: false,
    model: defaults.model,
    effort: defaults.effort,
    allowTools: [],
    denyTools: [],
    allowPaths: [],
    addDirs: [],
    attachments: [],
    timeoutMs: defaults.timeoutMs,
    resetSession: false,
    listModels: false,
    listSessions: false,
    forgetSession: "",
    swarmReview: false,
    quiet: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = (): string => {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for ${arg}`);
      }
      return argv[++i];
    };

    switch (arg) {
      case "-h":
      case "--help":
        opts.help = true;
        break;
      case "--session":
        opts.session = next();
        break;
      case "--workdir":
        opts.workdir = next();
        break;
      case "--prompt":
        opts.prompt = next();
        break;
      case "--prompt-file":
        opts.promptFile = next();
        break;
      case "--stdin":
        opts.stdin = true;
        break;
      case "--model":
        opts.model = next();
        break;
      case "--effort": {
        const level = next().toLowerCase();
        if (!VALID_EFFORTS.has(level)) {
          throw new Error(`Invalid --effort "${level}". Expected one of: ${[...VALID_EFFORTS].join(", ")}`);
        }
        opts.effort = level;
        break;
      }
      case "--allow-tool":
        opts.allowTools.push(next());
        break;
      case "--deny-tool":
        opts.denyTools.push(next());
        break;
      case "--allow-path":
        opts.allowPaths.push(next());
        break;
      case "--add-dir":
        opts.addDirs.push(next());
        break;
      case "--attachment":
        opts.attachments.push(next());
        break;
      case "--timeout-ms": {
        const parsed = Number.parseInt(next(), 10);
        if (!Number.isFinite(parsed) || parsed < 1000) {
          throw new Error("--timeout-ms must be >= 1000");
        }
        opts.timeoutMs = Math.min(parsed, MAX_TIMEOUT_MS);
        break;
      }
      case "--reset-session":
        opts.resetSession = true;
        break;
      case "--list-models":
        opts.listModels = true;
        break;
      case "--list-sessions":
        opts.listSessions = true;
        break;
      case "--forget-session":
        opts.forgetSession = next();
        break;
      case "--swarm-review":
        opts.swarmReview = true;
        break;
      case "--quiet":
        opts.quiet = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (opts.swarmReview) {
    for (const tool of opts.allowTools) {
      const command = /^shell\(([^()*]+?)(?::\*)?\)$/.exec(tool.trim())?.[1].trim();
      if (!command || /^(?:powershell|pwsh|cmd|bash|sh|git)(?:\.exe)?(?:\s|$)/i.test(command)) {
        throw new Error("--swarm-review forbids write and general shell grants; use only approved test prefixes.");
      }
    }
  }
  return opts;
}

export function swarmReviewVerdict(text: string): "PASS" | "DEFECTS_FOUND" | "BLOCKED" {
  const lines = text.trim().split(/\r?\n/);
  const header = /^(?:#+\s+)?(?:summary\s+)?verdict:\s*/i;
  if (!header.test(lines[0]) || lines.slice(1).some((line) => header.test(line.trim()))) return "BLOCKED";
  const value = lines[0].replace(header, "").trim().replace(/^\*\*(\w+)\*\*$/, "$1");
  return value === "PASS" || value === "DEFECTS_FOUND" ? value : "BLOCKED";
}

function readPrompt(opts: CliOptions): string {
  if (opts.promptFile) {
    return readFileSync(resolve(opts.promptFile), "utf8");
  }
  if (opts.stdin) {
    return readFileSync(0, "utf8");
  }
  return opts.prompt;
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  let defaults: DirectorConfig;
  let opts: CliOptions;
  try {
    defaults = loadConfig();
    opts = parseArgs(argv, defaults);
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  }

  if (opts.help) {
    printHelp(defaults);
    process.exit(0);
  }

  if (opts.listModels) {
    const models = await listModels();
    for (const m of models) {
      const efforts = m.supportedReasoningEfforts?.join(",") || "-";
      console.log(`${m.id}\t${m.name}\tefforts=[${efforts}]`);
    }
    process.exit(0);
  }

  if (opts.listSessions) {
    const sessions = await listSessions(opts.workdir);
    if (sessions.length === 0) {
      console.log("No sessions found.");
    } else {
      for (const s of sessions) {
        const label = s.logicalName ? `${s.logicalName} (${s.sessionId})` : s.sessionId;
        const summary = s.summary ? ` - ${s.summary}` : "";
        console.log(`${label}${summary}`);
      }
    }
    process.exit(0);
  }

  if (opts.forgetSession) {
    const removed = await forgetSession(opts.workdir, opts.forgetSession);
    console.log(
      removed
        ? `Forgot session "${opts.forgetSession}" for ${resolve(opts.workdir)}`
        : `No persisted session "${opts.forgetSession}" found for ${resolve(opts.workdir)}`,
    );
    process.exit(0);
  }

  const prompt = readPrompt(opts).trim();
  if (!prompt) {
    console.error("Error: prompt is required (--prompt, --prompt-file, or --stdin).");
    process.exit(2);
  }

  const result = await runTurn({
    sessionName: opts.session,
    workdir: opts.workdir,
    prompt: opts.swarmReview
      ? `${prompt}\n\nReview only; do not edit. Start your final response with exactly one line: Verdict: PASS, Verdict: DEFECTS_FOUND, or Verdict: BLOCKED. Use BLOCKED for incomplete checks. Immediately list actionable findings by file, evidence and required fix; keep the report concise.`
      : prompt,
    swarmReview: opts.swarmReview,
    model: opts.model,
    effort: opts.effort,
    allowTools: opts.allowTools,
    denyTools: opts.denyTools,
    allowPaths: opts.allowPaths,
    addDirs: opts.addDirs,
    attachments: opts.attachments,
    timeoutMs: opts.timeoutMs,
    resetSession: opts.resetSession,
    onProgress: opts.quiet ? undefined : (line) => console.error(line),
  });

  const verdict = opts.swarmReview && !result.timedOut && !result.aborted && !result.sessionError
    ? swarmReviewVerdict(result.finalText)
    : undefined;
  const exitCode = result.timedOut ? 124 : result.aborted ? 130 : result.sessionError ? 1
    : verdict === "DEFECTS_FOUND" ? 3 : verdict === "BLOCKED" ? 4 : 0;
  const exitLabel = result.timedOut ? "TIMEOUT" : result.aborted ? "ABORTED" : String(exitCode);
  console.log(`Session: ${opts.session} (${result.sessionId})`);
  console.log(`Workdir: ${result.workdir}`);
  console.log(`Model: ${result.model}`);
  console.log(`Exit: ${exitLabel}`);
  if (result.filesModified.length > 0) {
    console.log(`FilesModified: ${result.filesModified.join(", ")}`);
  }
  console.log("---");
  if (result.finalText) {
    console.log(result.finalText);
  }
  if (result.sessionError) {
    console.error(`SessionError (${result.sessionError.type}): ${result.sessionError.message}`);
  }

  // Keep the routing decision visible even when the host truncates a long report.
  if (!opts.swarmReview) process.exit(exitCode);
  if (verdict) console.log(`SwarmReview: ${verdict}`);
  process.exitCode = exitCode;
}
