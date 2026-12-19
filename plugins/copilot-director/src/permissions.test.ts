import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { PermissionHandlerInvocation, PermissionRequest } from "@github/copilot-sdk";
import { createPermissionPolicy, isPathWithin } from "./permissions.js";

const invocation: PermissionHandlerInvocation = { sessionId: "test-session" };

function makeReadReq(path: string, extra: Partial<Extract<PermissionRequest, { kind: "read" }>> = {}): PermissionRequest {
  return {
    kind: "read",
    path,
    intention: "Read file",
    ...extra,
  };
}

function makeWriteReq(
  fileName: string,
  extra: Partial<Extract<PermissionRequest, { kind: "write" }>> = {},
): PermissionRequest {
  return {
    kind: "write",
    fileName,
    diff: "--- a\n+++ b\n",
    intention: "Write file",
    canOfferSessionApproval: true,
    ...extra,
  };
}

function makeShellReq(
  fullCommandText: string,
  extra: Partial<Extract<PermissionRequest, { kind: "shell" }>> = {},
): PermissionRequest {
  return {
    kind: "shell",
    fullCommandText,
    intention: "Run shell command",
    canOfferSessionApproval: true,
    hasWriteFileRedirection: false,
    commands: [],
    possiblePaths: [],
    possibleUrls: [],
    ...extra,
  };
}

describe("isPathWithin", () => {
  const base = resolve("D:\\repo\\src");

  it("matches exact directory and nested paths", () => {
    expect(isPathWithin(base, base)).toBe(true);
    expect(isPathWithin(join(base, "index.ts"), base)).toBe(true);
    expect(isPathWithin(join(base, "nested", "util.ts"), base)).toBe(true);
  });

  it("rejects sibling prefix collisions and parent traversal", () => {
    expect(isPathWithin(resolve("D:\\repo\\src-other\\file.ts"), base)).toBe(false);
    expect(isPathWithin(join(base, "..", "other", "file.ts"), base)).toBe(false);
    expect(isPathWithin(resolve("D:\\repo"), base)).toBe(false);
  });
});

describe("createPermissionPolicy - read-only mode", () => {
  const workdir = resolve("D:\\workspace\\repo");
  const extraDir = resolve("D:\\workspace\\shared-docs");

  it("approves reads inside workdir and addDirs, rejects reads outside", async () => {
    const policy = createPermissionPolicy({ workdir, addDirs: [extraDir] });
    expect(policy.isReadOnly).toBe(true);

    expect(await policy.handler(makeReadReq("src/app.ts"), invocation)).toEqual({ kind: "approve-once" });
    expect(await policy.handler(makeReadReq(join(extraDir, "spec.md")), invocation)).toEqual({ kind: "approve-once" });

    const outside = await policy.handler(makeReadReq("../secret.txt"), invocation);
    expect(outside).toMatchObject({ kind: "reject" });
  });

  it("approves strictly read-only git inspection commands and blocks mutating/chained shell", async () => {
    const policy = createPermissionPolicy({ workdir });

    expect(await policy.handler(makeShellReq("git status"), invocation)).toEqual({ kind: "approve-once" });
    expect(await policy.handler(makeShellReq("git diff HEAD~1"), invocation)).toEqual({ kind: "approve-once" });
    expect(await policy.handler(makeShellReq("git log --oneline -n 10"), invocation)).toEqual({ kind: "approve-once" });
    expect(await policy.handler(makeShellReq("git show abc123"), invocation)).toEqual({ kind: "approve-once" });

    expect(await policy.handler(makeShellReq("git status && rm -rf ."), invocation)).toMatchObject({ kind: "reject" });
    expect(await policy.handler(makeShellReq("git diff > patch.txt", { hasWriteFileRedirection: true }), invocation)).toMatchObject({ kind: "reject" });
    expect(await policy.handler(makeShellReq("git diff --output=out.patch"), invocation)).toMatchObject({ kind: "reject" });
    expect(await policy.handler(makeShellReq("npm test"), invocation)).toMatchObject({ kind: "reject" });
  });

  it("rejects writes, url, and mcp requests in read-only mode", async () => {
    const policy = createPermissionPolicy({ workdir });

    const writeRes = await policy.handler(makeWriteReq("src/app.ts"), invocation);
    expect(writeRes).toMatchObject({ kind: "reject" });
    expect(policy.filesModified.size).toBe(0);

    const urlRes = await policy.handler(
      { kind: "url", url: "https://example.com", intention: "fetch" },
      invocation,
    );
    expect(urlRes).toMatchObject({ kind: "reject" });

    const mcpRes = await policy.handler(
      { kind: "mcp", serverName: "srv", toolName: "do", toolTitle: "Do", readOnly: true },
      invocation,
    );
    expect(mcpRes).toMatchObject({ kind: "reject" });
  });

  it("supports bounded review of a commit without permitting arbitrary pipelines or chains", async () => {
    const policy = createPermissionPolicy({ workdir, swarmReview: true });
    const diff = "git --no-pager diff bcf3429..3166f59664f4e614e57d52714953ae7c889aeb9a";
    const show = "git --no-pager show --stat 3166f59";
    for (const cmd of [diff, show, `${show} && git rev-parse HEAD`, "git rev-parse HEAD"]) {
      expect(await policy.handler(makeShellReq(cmd), invocation)).toEqual({ kind: "approve-once" });
    }
    for (const args of ["-First 340", "-Skip 690 -First 340", "-Skip 1030"]) {
      const result = await policy.handler(makeShellReq(`${diff} | Select-Object ${args}`), invocation);
      expect(result.kind).toBe(process.platform === "win32" ? "approve-once" : "reject");
    }
    for (const cmd of [
      `${diff} | Select-Object -First 10 | Out-File patch.txt`,
      `${diff} | Select-Object -Skip 1; git add .`,
      `${diff} | Select-Object -First $n`,
      `${show} && git rev-parse HEAD && git add .`,
      `${show} && git branch new`,
      `${diff} --output=patch.txt`,
      `${diff} > patch.txt`,
    ]) {
      expect(await policy.handler(makeShellReq(cmd), invocation)).toMatchObject({ kind: "reject" });
    }
    expect(await createPermissionPolicy({ workdir }).handler(makeShellReq(diff), invocation)).toMatchObject({ kind: "reject" });
    expect(await policy.handler(makeShellReq(diff, { hasWriteFileRedirection: true }), invocation)).toMatchObject({ kind: "reject" });
    const denied = createPermissionPolicy({ workdir, swarmReview: true, denyTools: ["shell(git diff)", "shell(git rev-parse)"] });
    for (const cmd of [diff, `${show} && git rev-parse HEAD`]) {
      expect(await denied.handler(makeShellReq(cmd), invocation)).toMatchObject({ kind: "reject" });
    }
  });
});

describe("createPermissionPolicy - write mode and --allow-path isolation", () => {
  const workdir = resolve("D:\\workspace\\repo");

  it("approves writes inside --allow-path and rejects writes outside it", async () => {
    const policy = createPermissionPolicy({
      workdir,
      allowTools: ["write"],
      allowPaths: ["src/owned", "tests/owned"],
    });

    const ok1 = await policy.handler(makeWriteReq("src/owned/parser.ts"), invocation);
    expect(ok1).toEqual({ kind: "approve-once" });

    const ok2 = await policy.handler(makeWriteReq(join(workdir, "tests", "owned", "parser.test.ts")), invocation);
    expect(ok2).toEqual({ kind: "approve-once" });

    // Inside workdir, but outside --allow-path
    const out1 = await policy.handler(makeWriteReq("src/other/file.ts"), invocation);
    expect(out1).toMatchObject({ kind: "reject" });
    if ("feedback" in out1 && out1.feedback) {
      expect(out1.feedback).toContain("outside owned --allow-path boundaries");
    }

    // Traversal out of --allow-path
    const out2 = await policy.handler(makeWriteReq("src/owned/../../README.md"), invocation);
    expect(out2).toMatchObject({ kind: "reject" });

    // Sibling prefix collision
    const out3 = await policy.handler(makeWriteReq("src/owned-extra/file.ts"), invocation);
    expect(out3).toMatchObject({ kind: "reject" });

    // Check resolvedPath & fileEdits.after.path enforcement
    const out4 = await policy.handler(
      makeWriteReq("src/owned/link.ts", { resolvedPath: join(workdir, "outside.ts") }),
      invocation,
    );
    expect(out4).toMatchObject({ kind: "reject" });

    const out5 = await policy.handler(
      makeWriteReq("src/owned/a.ts", {
        fileEdits: [{ after: { path: join(workdir, "outside.ts"), content: "x" } }],
      }),
      invocation,
    );
    expect(out5).toMatchObject({ kind: "reject" });

    // Only approved writes are tracked in filesModified
    expect([...policy.filesModified]).toEqual([
      resolve(workdir, "src/owned/parser.ts"),
      resolve(workdir, "tests/owned/parser.test.ts"),
    ]);
  });
});

describe("createPermissionPolicy - shell allow/deny rules", () => {
  const workdir = resolve("D:\\workspace\\repo");

  it("matches scoped shell(...) allow rules including cmd:* colon wildcards and blocks unmatched commands", async () => {
    const policy = createPermissionPolicy({
      workdir,
      allowTools: ["write", "shell(npm test)", "shell(npm run *)", "shell(node:*)", "shell(dotnet:*)"],
    });

    expect(await policy.handler(makeShellReq("npm test"), invocation)).toEqual({ kind: "approve-once" });
    expect(await policy.handler(makeShellReq("npm run build"), invocation)).toEqual({ kind: "approve-once" });
    expect(await policy.handler(makeShellReq("node script.mjs --flag"), invocation)).toEqual({ kind: "approve-once" });
    expect(await policy.handler(makeShellReq("dotnet test"), invocation)).toEqual({ kind: "approve-once" });
    expect(await policy.handler(makeShellReq("curl https://evil.com"), invocation)).toMatchObject({ kind: "reject" });

    // Multi-segment mixing read-only git + allowed dotnet
    const mixed = await policy.handler(
      makeShellReq("git status; dotnet test", {
        commandSegments: [
          { identifier: "git", fullCommandText: "git status" },
          { identifier: "dotnet", fullCommandText: "dotnet test" },
        ],
      }),
      invocation,
    );
    expect(mixed).toEqual({ kind: "approve-once" });
  });

  it("supports shell(powershell:*) on Windows while still enforcing deny rules", async () => {
    if (process.platform !== "win32") {
      return;
    }
    const policy = createPermissionPolicy({
      workdir,
      allowTools: ["shell(powershell:*)"],
    });

    expect(await policy.handler(makeShellReq("$files = Get-ChildItem ."), invocation)).toEqual({ kind: "approve-once" });
    expect(await policy.handler(makeShellReq("git push origin main"), invocation)).toMatchObject({ kind: "reject" });
    expect(await policy.handler(makeShellReq("git reset --hard HEAD~1"), invocation)).toMatchObject({ kind: "reject" });
  });

  it("always blocks default destructive commands and --deny-tool even with unrestricted shell", async () => {
    const policy = createPermissionPolicy({
      workdir,
      allowTools: ["shell"],
      denyTools: ["shell(npm publish*)"],
    });

    expect(await policy.handler(makeShellReq("npm test"), invocation)).toEqual({ kind: "approve-once" });
    expect(await policy.handler(makeShellReq("git push"), invocation)).toMatchObject({ kind: "reject" });
    expect(await policy.handler(makeShellReq("git push origin main"), invocation)).toMatchObject({ kind: "reject" });
    expect(await policy.handler(makeShellReq("git reset --hard HEAD~1"), invocation)).toMatchObject({ kind: "reject" });
    expect(await policy.handler(makeShellReq("git clean -fd"), invocation)).toMatchObject({ kind: "reject" });
    expect(await policy.handler(makeShellReq("npm publish --access public"), invocation)).toMatchObject({ kind: "reject" });

    // Segment-level deny check
    const chained = await policy.handler(
      makeShellReq("npm test && git push", {
        commandSegments: [
          { identifier: "npm", fullCommandText: "npm test" },
          { identifier: "git", fullCommandText: "git push" },
        ],
      }),
      invocation,
    );
    expect(chained).toMatchObject({ kind: "reject" });
  });
});
