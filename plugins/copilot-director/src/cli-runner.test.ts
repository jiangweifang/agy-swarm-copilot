import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig, main, parseArgs, swarmReviewVerdict } from "./cli-runner.js";
import * as engine from "./engine.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "copilot-director-cfg-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("swarm review", () => {
  it("recognizes both logged review formats even when later sections say PASS", () => {
    for (const heading of ["# Summary verdict: **DEFECTS_FOUND**", "# Summary verdict: DEFECTS_FOUND"]) {
      expect(swarmReviewVerdict(`${heading}\r\n\r\n### Other checks — PASS`)).toBe("DEFECTS_FOUND");
    }
    expect(swarmReviewVerdict("Verdict: PASS\nTests passed.")).toBe("PASS");
  });

  it("blocks missing, ambiguous, or incomplete verdicts", () => {
    for (const report of ["", "No issues mentioned", "Verdict: PASS except one issue", "Verdict: PASS\nVerdict: DEFECTS_FOUND"]) {
      expect(swarmReviewVerdict(report)).toBe("BLOCKED");
    }
  });

  it("rejects writer grants in swarm review mode but allows scoped test commands", () => {
    for (const tool of ["write", "shell", "shell(*)", "shell(powershell:*)", "shell(git:*)"]) {
      expect(() => parseArgs(["--allow-tool", tool, "--swarm-review"])).toThrow(/write/i);
    }
    expect(parseArgs(["--swarm-review", "--allow-tool", "shell(npm test:*)"]).swarmReview).toBe(true);
  });

  it.each([
    ["# Summary verdict: **DEFECTS_FOUND**\nP1: missing validation", "DEFECTS_FOUND", 3],
    ["Review incomplete", "BLOCKED", 4],
    ["Verdict: PASS\nConfirmed", "PASS", 0],
  ] as const)("routes the completed review %s to the right exit code", async (finalText, verdict, code) => {
    const previousExit = process.exitCode;
    const run = vi.spyOn(engine, "runTurn").mockResolvedValue({
      finalText, sessionId: "test", workdir: process.cwd(), model: "test",
      timedOut: false, aborted: false, sessionError: null, filesModified: [],
    });
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await main(["--swarm-review", "--prompt", "Review the change"]);
      expect(run).toHaveBeenCalledWith(expect.objectContaining({ swarmReview: true, allowTools: [] }));
      expect(log).toHaveBeenCalledWith(`Exit: ${code}`);
      expect(log).toHaveBeenLastCalledWith(`SwarmReview: ${verdict}`);
      expect(process.exitCode).toBe(code);
    } finally {
      process.exitCode = previousExit;
      vi.restoreAllMocks();
    }
  });
});

describe("loadConfig & parseArgs", () => {
  it("loads model, effort, and timeoutMs from plugin config.json", () => {
    const dir = makeTempDir();
    const pluginCfg = join(dir, "config.json");
    writeFileSync(
      pluginCfg,
      JSON.stringify({ model: "gpt-6.2-astra", effort: "high", timeoutMs: 300000 }),
      "utf8",
    );

    const cfg = loadConfig({
      pluginConfigPath: pluginCfg,
      userConfigPath: join(dir, "missing.json"),
    });

    expect(cfg).toEqual({ model: "gpt-6.2-astra", effort: "high", timeoutMs: 300000 });
  });

  it("lets user config and CLI flags override in order", () => {
    const dir = makeTempDir();
    const pluginCfg = join(dir, "plugin-config.json");
    const userCfg = join(dir, "user-config.json");
    writeFileSync(pluginCfg, JSON.stringify({ model: "gpt-6.3-astra", effort: "low" }), "utf8");
    writeFileSync(userCfg, JSON.stringify({ model: "gpt-6.2-sol", timeoutMs: 120000 }), "utf8");

    const fromFiles = loadConfig({ pluginConfigPath: pluginCfg, userConfigPath: userCfg });
    expect(fromFiles).toEqual({ model: "gpt-6.2-sol", effort: "low", timeoutMs: 120000 });

    const opts = parseArgs(["--model", "mai-code-2", "--effort", "xhigh", "--timeout-ms", "90000"], fromFiles);
    expect(opts.model).toBe("mai-code-2");
    expect(opts.effort).toBe("xhigh");
    expect(opts.timeoutMs).toBe(90000);
  });

  it("throws a clear error on invalid effort in config.json", () => {
    const dir = makeTempDir();
    const pluginCfg = join(dir, "config.json");
    writeFileSync(pluginCfg, JSON.stringify({ effort: "ultra" }), "utf8");

    expect(() =>
      loadConfig({ pluginConfigPath: pluginCfg, userConfigPath: join(dir, "missing.json") }),
    ).toThrow(/Invalid "effort"/);
  });
});
