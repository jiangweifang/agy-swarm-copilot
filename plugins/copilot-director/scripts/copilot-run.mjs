#!/usr/bin/env node
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const SESSION_STORE = join(tmpdir(), "copilot-director-sessions.json");
const DEFAULT_MODEL = process.env.COPILOT_MODEL || "gpt-6-astra";
const DEFAULT_EFFORT = "high";
const DEFAULT_TIMEOUT_MS = 600_000;
const MAX_TIMEOUT_MS = 1_800_000;
const DEFAULT_DENY_TOOLS = ["shell(git push)", "shell(git reset --hard*)"];

function printHelp() {
  console.log(`Usage: node copilot-run.mjs [options]

Options:
  --session <name>       Logical session name (e.g. "app:parser") [default: "default"]
  --workdir <path>       Working directory for Copilot [default: cwd]
  --prompt <text>        Prompt text
  --prompt-file <path>   Read prompt text from UTF-8 file (recommended on Windows)
  --stdin                Read prompt text from stdin
  --model <name>         Copilot model [default: COPILOT_MODEL or "gpt-6-astra"]
  --effort <level>       Reasoning effort: none|minimal|low|medium|high|xhigh|max [default: "high"]
  --allow-tool <tool>    Grant tool permission (repeatable; omit for read-only)
  --deny-tool <tool>     Deny tool permission (repeatable)
  --add-dir <dir>        Extra accessible directory (repeatable)
  --timeout-ms <ms>      Timeout in ms [default: 600000, max: 1800000]
  --reset-session        Start a fresh Copilot session UUID for this (workdir, session)
  -h, --help             Show this help`);
}

function parseArgs(argv) {
  const opts = {
    session: "default",
    workdir: process.cwd(),
    prompt: "",
    promptFile: "",
    stdin: false,
    model: DEFAULT_MODEL,
    effort: DEFAULT_EFFORT,
    allowTools: [],
    denyTools: [],
    addDirs: [],
    timeoutMs: DEFAULT_TIMEOUT_MS,
    resetSession: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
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
      case "--effort":
        opts.effort = next();
        break;
      case "--allow-tool":
        opts.allowTools.push(next());
        break;
      case "--deny-tool":
        opts.denyTools.push(next());
        break;
      case "--add-dir":
        opts.addDirs.push(next());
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
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }
  return opts;
}

function resolveCopilotBin() {
  if (process.env.COPILOT_MCP_BIN && existsSync(process.env.COPILOT_MCP_BIN)) {
    return process.env.COPILOT_MCP_BIN;
  }
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    const winDefault = join(process.env.LOCALAPPDATA, "GitHubCopilotCLI", "copilot.exe");
    if (existsSync(winDefault)) {
      return winDefault;
    }
  }
  return "copilot";
}

function getOrCreateSessionId(workdir, sessionName, reset) {
  let store = {};
  if (existsSync(SESSION_STORE)) {
    try {
      store = JSON.parse(readFileSync(SESSION_STORE, "utf8"));
    } catch {
      store = {};
    }
  }
  const key = `${resolve(workdir)}::${sessionName}`;
  if (reset || !store[key]) {
    store[key] = randomUUID();
    mkdirSync(dirname(SESSION_STORE), { recursive: true });
    writeFileSync(SESSION_STORE, JSON.stringify(store, null, 2), "utf8");
  }
  return store[key];
}

function readPrompt(opts) {
  if (opts.promptFile) {
    return readFileSync(resolve(opts.promptFile), "utf8");
  }
  if (opts.stdin) {
    return readFileSync(0, "utf8");
  }
  return opts.prompt;
}

function parseJsonLines(raw) {
  const messages = [];
  const filesModified = new Set();
  let model = null;
  let sessionError = null;

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let evt;
    try {
      evt = JSON.parse(trimmed);
    } catch {
      continue;
    }
    const type = evt?.type;
    const data = evt?.data ?? evt;
    if (type === "assistant.message" && typeof data?.content === "string" && data.content.trim()) {
      messages.push(data.content.trim());
    }
    if (typeof data?.model === "string" && data.model) {
      model = data.model;
    }
    if (Array.isArray(data?.filesModified)) {
      for (const f of data.filesModified) {
        if (typeof f === "string" && f) filesModified.add(f);
      }
    }
    if (type === "session.error" || type === "error") {
      const msg = data?.message || evt?.message || JSON.stringify(data);
      sessionError = { type: data?.type || type, message: String(msg) };
    }
  }

  return {
    finalText: messages.length > 0 ? messages[messages.length - 1] : "",
    allText: messages.join("\n\n"),
    filesModified: [...filesModified],
    model,
    sessionError,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  const prompt = readPrompt(opts).trim();
  if (!prompt) {
    console.error("Error: prompt is required (--prompt, --prompt-file, or --stdin).");
    process.exit(2);
  }

  const workdir = resolve(opts.workdir);
  const bin = resolveCopilotBin();
  const sessionId = getOrCreateSessionId(workdir, opts.session, opts.resetSession);

  const denyTools = [...opts.denyTools];
  if (opts.allowTools.length > 0) {
    for (const d of DEFAULT_DENY_TOOLS) {
      if (!denyTools.includes(d)) denyTools.push(d);
    }
  }

  const args = [
    "-p", prompt,
    "--output-format", "json",
    "--no-color",
    "--no-ask-user",
    "--session-id", sessionId,
  ];
  if (opts.model) args.push("--model", opts.model);
  if (opts.effort) args.push("--reasoning-effort", opts.effort);
  for (const t of opts.allowTools) args.push("--allow-tool", t);
  for (const t of denyTools) args.push("--deny-tool", t);
  for (const d of opts.addDirs) args.push("--add-dir", resolve(d));

  const child = spawn(bin, args, {
    cwd: workdir,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stdout = "";
  let stderr = "";
  let timedOut = false;

  child.stdout.on("data", (chunk) => {
    stdout += chunk.toString("utf8");
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf8");
  });

  const timer = setTimeout(() => {
    timedOut = true;
    try {
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 3000).unref();
    } catch {
      // ignore
    }
  }, opts.timeoutMs);

  child.on("error", (err) => {
    clearTimeout(timer);
    console.error(`Failed to launch Copilot CLI (${bin}): ${err.message}`);
    process.exit(1);
  });

  child.on("close", (code) => {
    clearTimeout(timer);
    const parsed = parseJsonLines(stdout);
    const modelLabel = parsed.model || opts.model;
    console.log(`Session: ${opts.session} (${sessionId})`);
    console.log(`Workdir: ${workdir}`);
    console.log(`Model: ${modelLabel}`);
    console.log(`Exit: ${timedOut ? "TIMEOUT" : code}`);
    if (parsed.filesModified.length > 0) {
      console.log(`FilesModified: ${parsed.filesModified.join(", ")}`);
    }
    console.log("---");
    if (parsed.finalText) {
      console.log(parsed.finalText);
    } else if (stdout.trim()) {
      console.log(stdout.trim());
    }
    if (parsed.sessionError) {
      console.error(`SessionError (${parsed.sessionError.type}): ${parsed.sessionError.message}`);
    }
    if (stderr.trim()) {
      console.error(`Stderr:\n${stderr.trim()}`);
    }
    if (timedOut) process.exit(124);
    if (parsed.sessionError && (code === 0 || code === null)) process.exit(1);
    process.exit(code ?? 1);
  });
}

main().catch((err) => {
  console.error(err?.message || String(err));
  process.exit(1);
});
