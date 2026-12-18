import { isAbsolute, relative, resolve, sep } from "node:path";
import type { PermissionHandler, PermissionRequest, PermissionRequestResult } from "@github/copilot-sdk";

export const DEFAULT_DENY_TOOLS: readonly string[] = [
  "shell(git push)",
  "shell(git push *)",
  "shell(git reset --hard*)",
  "shell(git clean -f*)",
  "shell(rm -rf /*)",
];

export interface PermissionPolicyOptions {
  workdir: string;
  addDirs?: readonly string[];
  allowTools?: readonly string[];
  denyTools?: readonly string[];
  allowPaths?: readonly string[];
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

function matchesPattern(value: string, pattern: string | null): boolean {
  if (pattern === null || pattern === "*") {
    return true;
  }
  const candidate = value.trim();
  if (pattern.endsWith("*")) {
    const prefix = pattern.slice(0, -1);
    return candidate.startsWith(prefix);
  }
  return candidate === pattern || candidate.startsWith(`${pattern} `) || candidate.startsWith(`${pattern}\t`);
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

  const denyRuleStrings = [...DEFAULT_DENY_TOOLS, ...(options.denyTools ?? [])];
  const denyRules = denyRuleStrings.map(parseToolRule);

  const filesModified = new Set<string>();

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
          return reject("Sandbox bypass is not permitted for read requests.");
        }
        const denied = findMatchingDeny("read", request.path);
        if (denied) {
          return reject(`Read denied by rule: ${denied}`);
        }
        const candidates = [resolve(workdir, request.path)];
        if (request.resolvedPath) {
          candidates.push(resolve(workdir, request.resolvedPath));
        }
        for (const candidate of candidates) {
          if (!isPathWithinAny(candidate, readRoots)) {
            return reject(
              `Read rejected: '${request.path}' is outside allowed directories (${readRoots.join(", ")}).`,
            );
          }
        }
        return { kind: "approved" };
      }

      case "write": {
        if (isReadOnly || !hasAllowRule("write")) {
          return reject("Write rejected: session is read-only (pass --allow-tool write to permit edits).");
        }
        if (request.requestSandboxBypass) {
          return reject("Sandbox bypass is not permitted for write requests.");
        }
        const denied = findMatchingDeny("write", request.fileName);
        if (denied) {
          return reject(`Write denied by rule: ${denied}`);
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
            return reject(
              `Write rejected: '${request.fileName}' is outside owned --allow-path boundaries (${writeRoots.join(", ")}).`,
            );
          }
        }

        filesModified.add(primaryTarget);
        return { kind: "approved" };
      }

      case "shell": {
        if (request.requestSandboxBypass) {
          return reject("Sandbox bypass is not permitted for shell commands.");
        }

        const fullCmd = request.fullCommandText.trim();
        const deniedFull = findMatchingDeny("shell", fullCmd);
        if (deniedFull) {
          return reject(`Shell command denied by rule: ${deniedFull}`);
        }
        if (request.commandSegments) {
          for (const seg of request.commandSegments) {
            const deniedSeg = findMatchingDeny("shell", seg.fullCommandText);
            if (deniedSeg) {
              return reject(`Shell command segment denied by rule: ${deniedSeg}`);
            }
          }
        }

        if (isStrictlyReadOnlyGitCommand(fullCmd, request.hasWriteFileRedirection)) {
          return { kind: "approved" };
        }

        if (isReadOnly) {
          return reject(
            `Read-only mode: shell command '${fullCmd}' is not permitted (only read-only git status/diff/log/show are allowed).`,
          );
        }

        // Unrestricted `shell` allow rule approves any non-denied command.
        if (hasAllowRule("shell")) {
          return { kind: "approved" };
        }

        // Scoped `shell(...)` rules must match the full command or every parsed segment.
        if (request.commandSegments && request.commandSegments.length > 0) {
          const allSegmentsAllowed = request.commandSegments.every((seg) =>
            hasAllowRule("shell", seg.fullCommandText),
          );
          if (allSegmentsAllowed) {
            return { kind: "approved" };
          }
        } else if (!SHELL_CHAIN_META_RE.test(fullCmd) && hasAllowRule("shell", fullCmd)) {
          return { kind: "approved" };
        }

        return reject(`Shell command rejected: '${fullCmd}' is not matched by any --allow-tool shell(...) rule.`);
      }

      case "url": {
        if (request.requestSandboxBypass) {
          return reject("Sandbox bypass is not permitted for URL requests.");
        }
        const denied = findMatchingDeny("url", request.url);
        if (denied) {
          return reject(`URL denied by rule: ${denied}`);
        }
        if (!isReadOnly && (hasAllowRule("url") || hasAllowRule("url", request.url))) {
          return { kind: "approved" };
        }
        return reject(`URL access rejected: '${request.url}' is not permitted.`);
      }

      case "mcp": {
        const mcpKey = `${request.serverName}:${request.toolName}`;
        const denied = findMatchingDeny("mcp", mcpKey) ?? findMatchingDeny("mcp", request.serverName);
        if (denied) {
          return reject(`MCP tool denied by rule: ${denied}`);
        }
        if (
          !isReadOnly &&
          (hasAllowRule("mcp") || hasAllowRule("mcp", request.serverName) || hasAllowRule("mcp", mcpKey))
        ) {
          return { kind: "approved" };
        }
        return reject(`MCP tool rejected: '${mcpKey}' is not permitted.`);
      }

      default:
        return reject(`Permission request kind '${request.kind}' is not permitted by copilot-director policy.`);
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
