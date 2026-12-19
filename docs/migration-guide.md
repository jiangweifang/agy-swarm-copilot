# 跨电脑迁移与排错手册（v2 零 MCP 版）

本手册说明如何将 `agy-copilot-patch`（`copilot-director` v2.0.0）迁移到其他电脑，以及从 v1（`unveroleone/copilot-mcp`）升级后的日常维护与常见故障排查。

---

## 一、调用链路

```text
Antigravity 桌面端 / IDE / VS Code / agy CLI
   └─ 插件层：~/.gemini/config/plugins/copilot-director/ (2 skills, 1 rule, 0 MCP)
       ├─ /copilot        ─▶ scripts/copilot-run.mjs ─▶ dist/cli-runner.js
       └─ /swarm_copilot  ─▶ 原生 Swarm 技术 Worker ───▶ scripts/copilot-run.mjs
                                                            └─▶ @github/copilot-sdk@1.x
                                                                    └─▶ 内置官方 Copilot CLI 运行时
```

---

### 已有 Copilot Director 的命令迁移

`/swarm-copilot` 已改名为 `/swarm_copilot`，不保留旧命令别名。请更新快捷提示和工作流中的旧拼写。`/copilot`、原生 `/swarm`、明确要求 Copilot 蜂群的自然语言入口及已有 Copilot 会话均保留。

手动覆盖安装时，先备份并移出插件技能目录下使用旧命令名的文件夹，避免两个入口同时出现。同步更新 `plugin.json`、`rules/AGENTS.md`、`skills/copilot/SKILL.md` 和整个 `skills/swarm_copilot/`，包括 `references/worker-briefs.md`。该参考文件只供协调者组装任务，不是独立技能。此次命令迁移无需改动 SDK、MCP 或登录配置。

按下方步骤校验后新开对话，检查 `/` 补全只显示新拼写，且 `/copilot`、`/swarm` 仍可用。协调技能直接使用原生 Swarm 看板，技术工作交给 Copilot；验证者默认只读，可以独立运行明确获准的测试，不代替作者修改产品代码。

## 二、手动安装步骤（如不使用一键脚本）

### 1. 清理旧版全局 `copilot` MCP（若从 v1 升级）
```powershell
agy mcp remove copilot
```

### 2. 编译 `copilot-director` SDK 引擎
```powershell
Set-Location plugins\copilot-director
npm install
npm run build
```

### 3. 安装 `copilot-director` 插件
将编译后的 `plugins/copilot-director`（包含 `dist/` 与 `node_modules/`）复制（或软链接/Junction）到：
- Windows：`%USERPROFILE%\.gemini\config\plugins\copilot-director`
- macOS / Linux：`~/.gemini/config/plugins/copilot-director`

### 4. 校验安装结果
```powershell
agy plugin validate "$env:USERPROFILE\.gemini\config\plugins\copilot-director" --strict
agy plugin list
```

---

## 三、验证与排错速查

### 验证 `@github/copilot-sdk` 与模型可用性
```powershell
node "$env:USERPROFILE\.gemini\config\plugins\copilot-director\scripts\copilot-run.mjs" --list-models
node "$env:USERPROFILE\.gemini\config\plugins\copilot-director\scripts\copilot-run.mjs" --session smoke --prompt "Reply with OK" --effort low --timeout-ms 60000
node "$env:USERPROFILE\.gemini\config\plugins\copilot-director\scripts\copilot-run.mjs" --forget-session smoke
```

### 常见故障表

| 现象 / 报错 | 原因与处理 |
| --- | --- |
| `/swarm_copilot` 提示缺少原生 `swarm` 工具 | 确认当前宿主提供并启用了原生 Swarm。无需复制内置技能或配置内置文件路径。 |
| 认证失败 / 未登录 | 运行 `copilot login` 完成 GitHub Copilot 授权，并确认已在 `https://github.com/settings/copilot` 开启 CLI 访问。 |
| `Cannot find module .../dist/cli-runner.js` | 未执行构建或未同步 `dist/` / `node_modules/`；在 `plugins/copilot-director` 运行 `npm install && npm run build`，并重新运行 `install.ps1` / `install.sh`。 |
| 默认模型不可用 | 使用 `--list-models` 查看账号可用模型，通过 `--model <name>` 或环境变量 `COPILOT_MODEL` 指定。 |
| 写入被拒绝（`Permission denied` / out-of-scope） | 未传 `--allow-tool write` 时处于只读模式；或传入 `--allow-path` 后目标文件不在允许目录内。检查 `--allow-path` 范围。 |
| Session 上下文需重置 | 传入 `--reset-session` 重新创建同名会话，或 `--forget-session <name>` 删除旧映射（会话映射保存在 `~/.gemini/copilot-director/sessions.json`）。 |
| 新安装的插件未生效 | 在 Antigravity 桌面端或 VS Code 中**新开一个对话**（必要时 Reload Window）。 |
| Windows 运行 `python` 无输出 | `PATH` 中命中了 `WindowsApps\python.exe` 空占位符；执行 `.\scripts\install.ps1 -FixPythonPath` 或在 Windows「应用执行别名」中关闭 Python 别名。 |
