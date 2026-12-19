import { isAbsolute, relative, resolve, sep } from "node:path";
import type { PermissionHandler, PermissionRequest, PermissionRequestResult } from "@github/copilot-sdk";

export const DEFAULT_DENY_TOOLS: readonly string[] = [
  "shell(git push)",
  "shell(git push *)",
  "shell(git reset --hard*)",
  "shell(git clean -f*)",
  "shell(rm -rf /*)",
];

export interface PermissionDecisionEvent {
  kind: string;
  approved: boolean;
  summary: string;
  feedback?: string;
}

export interface PermissionPolicyOptions {
  workdir: string;
  addDirs?: readonly string[];
  allowTools?: readonly string[];
  denyTools?: readonly string[];
  allowPaths?: readonly string[];
  swarmReview?: boolean;
  onDecision?: (event: PermissionDecisionEvent) => void;
}

export interface PermissionPolicy {
  handler: PermissionHandler;
  filesModified: Set<string>;
  isReadOnly: boolean;
  readRoots: string[];
  writeRoots: string[];
}

interface ParsedToolRule {
  kind: string;
  pattern: string | null;
}

const READ_ONLY_GIT_RE = /^git\s+(?:status|diff|log|show)(?:\s|$)/i;
const SHELL_CHAIN_META_RE = /(&&|\|\||;|\||`|\$\(|>|<|\r|\n)/;
const GIT_OUTPUT_FLAG_RE = /(?:^|\s)(?:--output(?:=|\s)|--ext-diff(?:\s|$)|-o(?:\s|$))/;

function normalizeForComparison(p: string): string {
  const resolved = resolve(p);
  const trimmed = resolved.length > 1 && resolved.endsWith(sep) ? resolved.slice(0, -1) : resolved;
  return process.platform === "win32" ? trimmed.toLowerCase() : trimmed;
}

export function isPathWithin(targetPath: string, baseDir: string): boolean {
  const normTarget = normalizeForComparison(targetPath);
  const normBase = normalizeForComparison(baseDir);
  if (normTarget === normBase) {
    return true;
  }
  const rel = relative(normBase, normTarget);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

export function isPathWithinAny(targetPath: string, baseDirs: readonly string[]): boolean {
  return baseDirs.some((base) => isPathWithin(targetPath, base));
}

function parseToolRule(raw: string): ParsedToolRule {
  const trimmed = raw.trim();
  const openIdx = trimmed.indexOf("(");
  if (openIdx !== -1 && trimmed.endsWith(")")) {
    return {
      kind: trimmed.slice(0, openIdx).trim().toLowerCase(),
      pattern: trimmed.slice(openIdx + 1, -1).trim(),
    };
  }
  return {
    kind: trimmed.toLowerCase(),
    pattern: null,
  };
}

function matchesCommandPrefix(candidate: string, prefix: string): boolean {
  const isWin = process.platform === "win32";
  const cand = isWin ? candidate.toLowerCase() : candidate;
  const pref = isWin ? prefix.toLowerCase() : prefix;
  if (cand === pref || cand.startsWith(`${pref} `) || cand.startsWith(`${pref}\t`)) {
    return true;
  }
  if (isWin && !pref.includes(" ") && !pref.includes("\t")) {
    for (const ext of [".exe", ".cmd", ".bat", ".ps1"]) {
      const withExt = `${pref}${ext}`;
      if (cand === withExt || cand.startsWith(`${withExt} `) || cand.startsWith(`${withExt}\t`)) {
        return true;
      }
    }
  }
  return false;
}

function matchesPattern(value: string, pattern: string | null): boolean {
  if (pattern === null || pattern === "*") {
    return true;
  }
  const candidate = value.trim();
  // Support CLI-style colon wildcard syntax such as "shell(node:*)" or "shell(npm run:*)"
  if (pattern.endsWith(":*")) {
    const cmdPrefix = pattern.slice(0, -2).trim();
    if (!cmdPrefix || cmdPrefix === "*") {
      return true;
    }
    return matchesCommandPrefix(candidate, cmdPrefix);
  }
  if (pattern.endsWith("*")) {
    const prefix = pattern.slice(0, -1);
    if (process.platform === "win32") {
      return candidate.toLowerCase().startsWith(prefix.toLowerCase());
    }
    return candidate.startsWith(prefix);
  }
  return matchesCommandPrefix(candidate, pattern);
}

function isStrictlyReadOnlyGitCommand(commandText: string, hasWriteFileRedirection: boolean): boolean {
  if (hasWriteFileRedirection) {
    return false;
  }
  const trimmed = commandText.trim();
  if (!trimmed || SHELL_CHAIN_META_RE.test(trimmed)) {
    return false;
  }
  if (!READ_ONLY_GIT_RE.test(trimmed)) {
    return false;
  }
  if (GIT_OUTPUT_FLAG_RE.test(trimmed)) {
    return false;
  }
  return true;
}

// Match whole review commands, never arbitrary shell pipelines or chained commands.
function reviewGitParts(command: string): string[] | undefined {
  if (command === "git rev-parse HEAD") return [command];
  const diff = /^(git --no-pager diff [a-f0-9]{4,64}\.\.[a-f0-9]{4,64})(?: \| (Select-Object (?:-Skip \d+(?: -First \d+)?|-First \d+)))?$/.exec(command);
  const show = /^(git --no-pager show --stat [a-f0-9]{4,64})(?: && (git rev-parse HEAD))?$/.exec(command);
  const match = diff ?? show;
  if (!match || (diff?.[2] && process.platform !== "win32")) return undefined;
  const parts = [match[1], match[1].replace("git --no-pager ", "git ")];
  if (match[2]) parts.push(match[2]);
  return parts;
}

function approve(): PermissionRequestResult {
  // @github/copilot-sdk runtime permission orchestrator expects "approve-once"
  // (returning legacy "approved" fails the native tool permission flow).
  return { kind: "approve-once" };
}

function reject(feedback: string): PermissionRequestResult {
  return { kind: "reject", feedback };
}

export function createPermissionPolicy(options: PermissionPolicyOptions): PermissionPolicy {
  const workdir = resolve(options.workdir);
  const addDirs = (options.addDirs ?? []).map((d) => resolve(workdir, d));
  const readRoots = [workdir, ...addDirs];
  const allowPaths = (options.allowPaths ?? []).map((p) => resolve(workdir, p));
  const writeRoots = allowPaths.length > 0 ? allowPaths : readRoots;

  const allowRules = (options.allowTools ?? []).map(parseToolRule);
  const isReadOnly = allowRules.length === 0;
  const allowWindowsPowerShell =
    process.platform === "win32" &&
    allowRules.some((rule) => {
      if (rule.kind !== "shell" || rule.pattern === null) {
        return false;
      }
      const lower = rule.pattern.toLowerCase();
      return (
        lower === "powershell:*" ||
        lower === "powershell *" ||
        lower === "powershell*" ||
        lower === "powershell" ||
        lower === "pwsh:*" ||
        lower === "pwsh *" ||
        lower === "pwsh*" ||
        lower === "pwsh"
      );
    });

  const denyRuleStrings = [...DEFAULT_DENY_TOOLS, ...(options.denyTools ?? [])];
  const denyRules = denyRuleStrings.map(parseToolRule);

  const filesModified = new Set<string>();

  function emitDecision(kind: string, approved: boolean, summary: string, feedback?: string): void {
    options.onDecision?.({ kind, approved, summary, feedback });
  }

  function approveWithLog(kind: string, summary: string): PermissionRequestResult {
    emitDecision(kind, true, summary);
    return approve();
  }

  function rejectWithLog(kind: string, summary: string, feedback: string): PermissionRequestResult {
    emitDecision(kind, false, summary, feedback);
    return reject(feedback);
  }

  function findMatchingDeny(kind: string, value: string): string | null {
    for (let i = 0; i < denyRules.length; i++) {
      const rule = denyRules[i];
      if (rule.kind === kind && matchesPattern(value, rule.pattern)) {
        return denyRuleStrings[i];
      }
    }
    return null;
  }

  function hasAllowRule(kind: string, value?: string): boolean {
    return allowRules.some((rule) => {
      if (rule.kind !== kind) {
        return false;
      }
      if (value === undefined) {
        return rule.pattern === null;
      }
      return matchesPattern(value, rule.pattern);
    });
  }

  const handler: PermissionHandler = (request: PermissionRequest): PermissionRequestResult => {
    switch (request.kind) {
      case "read": {
        if (request.requestSandboxBypass) {
          return rejectWithLog("read", request.path, "Sandbox bypass is not permitted for read requests.");
        }
        const denied = findMatchingDeny("read", request.path);
        if (denied) {
          return rejectWithLog("read", request.path, `Read denied by rule: ${denied}`);
        }
        const candidates = [resolve(workdir, request.path)];
        if (request.resolvedPath) {
          candidates.push(resolve(workdir, request.resolvedPath));
        }
        for (const candidate of candidates) {
          if (!isPathWithinAny(candidate, readRoots)) {
            return rejectWithLog(
              "read",
              request.path,
              `Read rejected: '${request.path}' is outside allowed directories (${readRoots.join(", ")}).`,
            );
          }
        }
        return approveWithLog("read", request.path);
      }

      case "write": {
        if (isReadOnly || !hasAllowRule("write")) {
          return rejectWithLog(
            "write",
            request.fileName,
            "Write rejected: session is read-only (pass --allow-tool write to permit edits).",
          );
        }
        if (request.requestSandboxBypass) {
          return rejectWithLog("write", request.fileName, "Sandbox bypass is not permitted for write requests.");
        }
        const denied = findMatchingDeny("write", request.fileName);
        if (denied) {
          return rejectWithLog("write", request.fileName, `Write denied by rule: ${denied}`);
        }

        const primaryTarget = resolve(workdir, request.fileName);
        const candidates = [primaryTarget];
        if (request.resolvedPath) {
          candidates.push(resolve(workdir, request.resolvedPath));
        }
        if (request.fileEdits) {
          for (const edit of request.fileEdits) {
            if (edit.after?.path) {
              candidates.push(resolve(workdir, edit.after.path));
            }
          }
        }

        for (const candidate of candidates) {
          if (!isPathWithinAny(candidate, writeRoots)) {
            return rejectWithLog(
              "write",
              request.fileName,
              `Write rejected: '${request.fileName}' is outside owned --allow-path boundaries (${writeRoots.join(", ")}).`,
            );
          }
        }

        filesModified.add(primaryTarget);
        return approveWithLog("write", request.fileName);
      }

      case "shell": {
        const fullCmd = request.fullCommandText.trim();
        if (request.requestSandboxBypass) {
          return rejectWithLog("shell", fullCmd, "Sandbox bypass is not permitted for shell commands.");
        }

        const deniedFull = findMatchingDeny("shell", fullCmd);
        if (deniedFull) {
          return rejectWithLog("shell", fullCmd, `Shell command denied by rule: ${deniedFull}`);
        }
        if (request.commandSegments) {
          for (const seg of request.commandSegments) {
            const deniedSeg = findMatchingDeny("shell", seg.fullCommandText);
            if (deniedSeg) {
              return rejectWithLog("shell", fullCmd, `Shell command segment denied by rule: ${deniedSeg}`);
            }
          }
        }

        if (options.swarmReview && !request.hasWriteFileRedirection) {
          const parts = reviewGitParts(fullCmd);
          if (parts) {
            for (const part of parts) {
              const denied = findMatchingDeny("shell", part);
              if (denied) return rejectWithLog("shell", fullCmd, `Review command denied by rule: ${denied}`);
            }
            return approveWithLog("shell", fullCmd);
          }
        }

        if (isStrictlyReadOnlyGitCommand(fullCmd, request.hasWriteFileRedirection)) {
          return approveWithLog("shell", fullCmd);
        }

        if (isReadOnly) {
          return rejectWithLog(
            "shell",
            fullCmd,
            `Read-only mode: use standalone git status/diff/log/show without pipes or chaining. Rejected: '${fullCmd}'.`,
          );
        }

        // Unrestricted `shell` allow rule (or `shell(powershell:*)` on Windows) approves any non-denied command.
        if (hasAllowRule("shell") || allowWindowsPowerShell) {
          return approveWithLog("shell", fullCmd);
        }

        // Scoped `shell(...)` rules must match the full command or every parsed segment.
        if (request.commandSegments && request.commandSegments.length > 0) {
          const allSegmentsAllowed = request.commandSegments.every(
            (seg) =>
              hasAllowRule("shell", seg.fullCommandText) ||
              (!request.hasWriteFileRedirection && isStrictlyReadOnlyGitCommand(seg.fullCommandText, false)),
          );
          if (allSegmentsAllowed) {
            return approveWithLog("shell", fullCmd);
          }
        } else if (!SHELL_CHAIN_META_RE.test(fullCmd) && hasAllowRule("shell", fullCmd)) {
          return approveWithLog("shell", fullCmd);
        }

        return rejectWithLog(
          "shell",
          fullCmd,
          `Shell command rejected: '${fullCmd}' is not matched by any --allow-tool shell(...) rule.`,
        );
      }

      case "url": {
        if (request.requestSandboxBypass) {
          return rejectWithLog("url", request.url, "Sandbox bypass is not permitted for URL requests.");
        }
        const denied = findMatchingDeny("url", request.url);
        if (denied) {
          return rejectWithLog("url", request.url, `URL denied by rule: ${denied}`);
        }
        if (!isReadOnly && (hasAllowRule("url") || hasAllowRule("url", request.url))) {
          return approveWithLog("url", request.url);
        }
        return rejectWithLog("url", request.url, `URL access rejected: '${request.url}' is not permitted.`);
      }

      case "mcp": {
        const mcpKey = `${request.serverName}:${request.toolName}`;
        const denied = findMatchingDeny("mcp", mcpKey) ?? findMatchingDeny("mcp", request.serverName);
        if (denied) {
          return rejectWithLog("mcp", mcpKey, `MCP tool denied by rule: ${denied}`);
        }
        if (
          !isReadOnly &&
          (hasAllowRule("mcp") || hasAllowRule("mcp", request.serverName) || hasAllowRule("mcp", mcpKey))
        ) {
          return approveWithLog("mcp", mcpKey);
        }
        return rejectWithLog("mcp", mcpKey, `MCP tool rejected: '${mcpKey}' is not permitted.`);
      }

      default:
        return rejectWithLog(
          request.kind,
          request.kind,
          `Permission request kind '${request.kind}' is not permitted by copilot-director policy.`,
        );
    }
  };

  return {
    handler,
    filesModified,
    isReadOnly,
    readRoots,
    writeRoots,
  };
}
