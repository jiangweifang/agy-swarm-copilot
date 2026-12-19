import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  CopilotClient,
  RuntimeConnection,
  type CopilotSession,
  type MessageOptions,
  type ModelInfo,
  type SessionEvent,
  type SessionMetadata,
} from "@github/copilot-sdk";
import { createPermissionPolicy } from "./permissions.js";

export const SESSION_STORE_PATH = join(homedir(), ".gemini", "copilot-director", "sessions.json");

type SessionStore = Record<string, string>;

export interface RunTurnOptions {
  sessionName: string;
  workdir: string;
  prompt: string;
  model: string;
  effort: string;
  allowTools: string[];
  denyTools: string[];
  allowPaths: string[];
  swarmReview?: boolean;
  addDirs: string[];
  attachments: string[];
  timeoutMs: number;
  resetSession: boolean;
  onProgress?: (line: string) => void;
}

export interface RunTurnResult {
  sessionId: string;
  workdir: string;
  model: string;
  finalText: string;
  filesModified: string[];
  timedOut: boolean;
  aborted: boolean;
  sessionError: { type: string; message: string } | null;
}

export interface ListedSessionEntry {
  logicalName?: string;
  sessionId: string;
  workdir?: string;
  summary?: string;
  modifiedTime?: string;
}

function sessionKey(workdir: string, sessionName: string): string {
  const canonical = resolve(workdir);
  const norm = process.platform === "win32" ? canonical.toLowerCase() : canonical;
  return `${norm}::${sessionName}`;
}

export function loadSessionStore(storePath: string = SESSION_STORE_PATH): SessionStore {
  if (!existsSync(storePath)) {
    return {};
  }
  try {
    const raw = readFileSync(storePath, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as SessionStore;
    }
    return {};
  } catch {
    return {};
  }
}

export function saveSessionStore(store: SessionStore, storePath: string = SESSION_STORE_PATH): void {
  mkdirSync(dirname(storePath), { recursive: true });
  writeFileSync(storePath, JSON.stringify(store, null, 2), "utf8");
}

function createClient(): CopilotClient {
  const binOverride = process.env.COPILOT_CLI_BIN?.trim();
  if (binOverride) {
    return new CopilotClient({
      connection: RuntimeConnection.forStdio({ path: binOverride }),
    });
  }
  return new CopilotClient();
}

async function stopClientSafely(client: CopilotClient): Promise<void> {
  const STOP_TIMEOUT_MS = 5000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      client.stop(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Client stop timed out")), STOP_TIMEOUT_MS);
        timer.unref?.();
      }),
    ]);
  } catch {
    await client.forceStop().catch(() => {});
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

function truncateOneLine(text: string, maxLen: number = 120): string {
  const single = text.replace(/\s+/g, " ").trim();
  return single.length > maxLen ? `${single.slice(0, maxLen - 3)}...` : single;
}

function summarizeToolArgs(args: unknown): string {
  if (!args || typeof args !== "object") {
    return "";
  }
  const obj = args as Record<string, unknown>;
  for (const key of ["path", "pattern", "command", "query", "url", "fileName"]) {
    const val = obj[key];
    if (typeof val === "string" && val.trim()) {
      return truncateOneLine(val, 100);
    }
  }
  return "";
}

export async function runTurn(options: RunTurnOptions): Promise<RunTurnResult> {
  const workdir = resolve(options.workdir);
  const resolvedAddDirs = options.addDirs.map((d) => resolve(workdir, d));
  const startedAt = Date.now();
  let lastProgressAt = startedAt;
  let turnCount = 0;

  const progress = (msg: string): void => {
    lastProgressAt = Date.now();
    options.onProgress?.(`[copilot] ${msg}`);
  };

  const permissionPolicy = createPermissionPolicy({
    workdir,
    addDirs: resolvedAddDirs,
    allowTools: options.allowTools,
    denyTools: options.denyTools,
    allowPaths: options.allowPaths,
    swarmReview: options.swarmReview,
    onDecision: (decision) => {
      if (!decision.approved) {
        progress(`permission rejected (${decision.kind}): ${truncateOneLine(decision.feedback || decision.summary, 140)}`);
      }
    },
  });

  progress(`starting client (model=${options.model}, effort=${options.effort}, mode=${permissionPolicy.isReadOnly ? "read-only" : "allow-tools"})`);
  const client = createClient();
  await client.start();

  let session: CopilotSession | null = null;
  let sessionId = "";
  let timedOut = false;
  let aborted = false;
  let sessionError: { type: string; message: string } | null = null;
  let observedModel: string | null = null;
  const assistantMessages: string[] = [];

  const store = loadSessionStore();
  const key = sessionKey(workdir, options.sessionName);
  const existingId = store[key];

  const baseSessionConfig = {
    workingDirectory: workdir,
    model: options.model,
    reasoningEffort: options.effort,
    additionalDirectories: resolvedAddDirs.length > 0 ? resolvedAddDirs : undefined,
    onPermissionRequest: permissionPolicy.handler,
  };

  try {
    if (!options.resetSession && existingId) {
      try {
        session = await client.resumeSession(existingId, baseSessionConfig);
        sessionId = session.sessionId;
      } catch {
        // Persisted session may have been pruned; fall back to creating a fresh session.
        session = null;
      }
    }

    if (!session) {
      sessionId = randomUUID();
      session = await client.createSession({
        sessionId,
        ...baseSessionConfig,
      });
      sessionId = session.sessionId;
      store[key] = sessionId;
      saveSessionStore(store);
    }

    progress(`session ready: ${options.sessionName} (${sessionId.slice(0, 8)})`);

    const unsubscribe = session.on((event: SessionEvent) => {
      if (event.type === "assistant.turn_start") {
        turnCount += 1;
        progress(`turn ${turnCount} started`);
      } else if (event.type === "tool.execution_start") {
        const preview = summarizeToolArgs(event.data?.arguments);
        progress(`tool: ${event.data?.toolName || "unknown"}${preview ? ` (${preview})` : ""}`);
      } else if (event.type === "tool.execution_complete") {
        if (event.data && event.data.success === false) {
          const errMsg = event.data.error?.message || event.data.result?.content || "failed";
          progress(`tool error: ${truncateOneLine(String(errMsg), 140)}`);
        }
      } else if (event.type === "assistant.message") {
        const content = event.data?.content;
        if (typeof content === "string" && content.trim()) {
          assistantMessages.push(content.trim());
        }
      } else if (event.type === "session.model_change") {
        if (typeof event.data?.newModel === "string" && event.data.newModel) {
          observedModel = event.data.newModel;
          progress(`model changed: ${observedModel}`);
        }
      } else if (event.type === "session.error") {
        sessionError = {
          type: event.data?.errorType || "session.error",
          message: event.data?.message || "Unknown session error",
        };
        progress(`session error (${sessionError.type}): ${truncateOneLine(sessionError.message, 140)}`);
      }
    });

    const HEARTBEAT_MS = 20_000;
    const heartbeatTimer = setInterval(() => {
      const idleMs = Date.now() - lastProgressAt;
      if (idleMs >= HEARTBEAT_MS - 500) {
        const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
        progress(`still running... (${elapsedSec}s elapsed, turn ${turnCount})`);
      }
    }, HEARTBEAT_MS);
    heartbeatTimer.unref?.();

    const activeSession = session;
    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      void activeSession.abort().catch(() => {});
    }, options.timeoutMs);
    timeoutTimer.unref?.();

    const onSignal = () => {
      aborted = true;
      void activeSession.abort().catch(() => {});
    };
    process.once("SIGINT", onSignal);
    process.once("SIGTERM", onSignal);

    try {
      const messageOptions: MessageOptions = {
        prompt: options.prompt,
      };
      if (options.attachments.length > 0) {
        messageOptions.attachments = options.attachments.map((p) => ({
          type: "file" as const,
          path: resolve(workdir, p),
        }));
      }

      const reply = await activeSession.sendAndWait(messageOptions, options.timeoutMs);
      const replyContent = reply?.data?.content?.trim();
      const finalText =
        replyContent ||
        (assistantMessages.length > 0 ? assistantMessages[assistantMessages.length - 1] : "");

      return {
        sessionId,
        workdir,
        model: observedModel ?? options.model,
        finalText,
        filesModified: [...permissionPolicy.filesModified],
        timedOut,
        aborted,
        sessionError,
      };
    } catch (err) {
      if (timedOut || aborted) {
        const finalText =
          assistantMessages.length > 0 ? assistantMessages[assistantMessages.length - 1] : "";
        return {
          sessionId,
          workdir,
          model: observedModel ?? options.model,
          finalText,
          filesModified: [...permissionPolicy.filesModified],
          timedOut,
          aborted,
          sessionError,
        };
      }
      throw err;
    } finally {
      clearInterval(heartbeatTimer);
      clearTimeout(timeoutTimer);
      process.removeListener("SIGINT", onSignal);
      process.removeListener("SIGTERM", onSignal);
      unsubscribe();
    }
  } finally {
    if (session) {
      await session.disconnect().catch(() => {});
    }
    await stopClientSafely(client);
  }
}

export async function listModels(): Promise<ModelInfo[]> {
  const client = createClient();
  await client.start();
  try {
    return await client.listModels();
  } finally {
    await stopClientSafely(client);
  }
}

export async function listSessions(workdir?: string): Promise<ListedSessionEntry[]> {
  const store = loadSessionStore();
  const reverseMap = new Map<string, { logicalName: string; workdir: string }>();
  for (const [k, id] of Object.entries(store)) {
    const sepIdx = k.lastIndexOf("::");
    if (sepIdx !== -1) {
      reverseMap.set(id, {
        workdir: k.slice(0, sepIdx),
        logicalName: k.slice(sepIdx + 2),
      });
    }
  }

  const client = createClient();
  await client.start();
  try {
    const resolvedWorkdir = workdir ? resolve(workdir) : undefined;
    const remoteSessions: SessionMetadata[] = await client.listSessions(
      resolvedWorkdir ? { workingDirectory: resolvedWorkdir } : undefined,
    );
    return remoteSessions.map((meta) => {
      const mapped = reverseMap.get(meta.sessionId);
      return {
        logicalName: mapped?.logicalName,
        sessionId: meta.sessionId,
        workdir: meta.context?.workingDirectory ?? mapped?.workdir,
        summary: meta.summary,
        modifiedTime: meta.modifiedTime ? new Date(meta.modifiedTime).toISOString() : undefined,
      };
    });
  } finally {
    await stopClientSafely(client);
  }
}

export async function forgetSession(workdir: string, sessionName: string): Promise<boolean> {
  const store = loadSessionStore();
  const key = sessionKey(workdir, sessionName);
  const sessionId = store[key];
  if (!sessionId) {
    return false;
  }

  const client = createClient();
  await client.start();
  try {
    await client.deleteSession(sessionId).catch(() => {});
  } finally {
    await stopClientSafely(client);
  }

  delete store[key];
  saveSessionStore(store);
  return true;
}
