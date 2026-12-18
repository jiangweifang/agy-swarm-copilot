import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig, parseArgs } from "./cli-runner.js";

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
      env: {},
    });

    expect(cfg).toEqual({ model: "gpt-6.2-astra", effort: "high", timeoutMs: 300000 });
  });

  it("lets user config, env vars, and CLI flags override in order", () => {
    const dir = makeTempDir();
    const pluginCfg = join(dir, "plugin-config.json");
    const userCfg = join(dir, "user-config.json");
    writeFileSync(pluginCfg, JSON.stringify({ model: "gpt-6.3-astra", effort: "low" }), "utf8");
    writeFileSync(userCfg, JSON.stringify({ model: "gpt-6.2-sol", timeoutMs: 120000 }), "utf8");

    const fromFiles = loadConfig({ pluginConfigPath: pluginCfg, userConfigPath: userCfg, env: {} });
    expect(fromFiles).toEqual({ model: "gpt-6.2-sol", effort: "low", timeoutMs: 120000 });

    const fromEnv = loadConfig({
      pluginConfigPath: pluginCfg,
      userConfigPath: userCfg,
      env: { COPILOT_MODEL: "gpt-6-astra", COPILOT_EFFORT: "medium" },
    });
    expect(fromEnv).toEqual({ model: "gpt-6-astra", effort: "medium", timeoutMs: 120000 });

    const opts = parseArgs(["--model", "mai-code-2", "--effort", "xhigh", "--timeout-ms", "90000"], fromEnv);
    expect(opts.model).toBe("mai-code-2");
    expect(opts.effort).toBe("xhigh");
    expect(opts.timeoutMs).toBe(90000);
  });

  it("throws a clear error on invalid effort in config.json", () => {
    const dir = makeTempDir();
    const pluginCfg = join(dir, "config.json");
    writeFileSync(pluginCfg, JSON.stringify({ effort: "ultra" }), "utf8");

    expect(() =>
      loadConfig({ pluginConfigPath: pluginCfg, userConfigPath: join(dir, "missing.json"), env: {} }),
    ).toThrow(/Invalid "effort"/);
  });
});
