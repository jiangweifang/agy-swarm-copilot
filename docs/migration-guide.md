# 跨电脑迁移与排错手册

本手册说明如何将 `agy-copilot-patch` 迁移到其他电脑，以及日常维护和常见故障排查。

---

## 一、调用链路

```text
Antigravity 桌面端 / IDE / VS Code / agy CLI
   ├─ 插件层：~/.gemini/config/plugins/copilot-director/ (5 skills, 1 agent, 1 rule)
   └─(MCP stdio)─▶ 上游 unveroleone/copilot-mcp (dist/index.js)
                       └─(spawn 子进程)─▶ 本机 GitHub Copilot CLI (copilot)
                                              └─▶ COPILOT_MODEL (默认 gpt-6-astra)
```

---

## 二、手动安装步骤（如不使用一键脚本）

### 1. 克隆并编译上游 `unveroleone/copilot-mcp`
```powershell
$dest = "$env:USERPROFILE\.gemini\antigravity\scratch\copilot-mcp"
git clone https://github.com/unveroleone/copilot-mcp.git $dest
Set-Location $dest
npx -y pnpm install --frozen-lockfile
npx -y pnpm build
```
> 若新版 `pnpm` 报 `ERR_PNPM_IGNORED_BUILDS`（拦截开发依赖 `esbuild` 脚本），仅影响 `tsx` 开发/测试命令，不影响 `npx -y pnpm build`（`tsc`）生成 `dist/index.js`。

### 2. 全局注册 `copilot` MCP 到 `agy`
先查看绝对路径：
```powershell
(Get-Command node).Source
(Get-Command copilot).Source
```
再用 `agy mcp add` 注册：
```powershell
agy mcp add `
  --env "COPILOT_MCP_BIN=<copilot 绝对路径>" `
  --env "COPILOT_MODEL=gpt-6-astra" `
  copilot `
  "<node 绝对路径>" `
  "$env:USERPROFILE\.gemini\antigravity\scratch\copilot-mcp\dist\index.js"
```

### 3. 安装 `copilot-director` 插件
将本仓库的 `plugins/copilot-director` 复制（或软链接/Junction）到：
- Windows：`%USERPROFILE%\.gemini\config\plugins\copilot-director`
- macOS / Linux：`~/.gemini/config/plugins/copilot-director`

### 4. 校验安装结果
```powershell
agy mcp list
agy plugin validate "$env:USERPROFILE\.gemini\config\plugins\copilot-director" --strict
agy plugin list
```

---

## 三、验证与排错速查

### 验证 Copilot CLI 默认模型可用
```powershell
$env:COPILOT_MODEL = "gpt-6-astra"
copilot -p "Reply with OK" --output-format json --no-color --no-ask-user
```

### 常见故障表

| 现象 / 报错 | 原因与处理 |
| --- | --- |
| `Error: No supported model available`（`exitCode: 1`） | 未配置 `COPILOT_MODEL` 或当前账号不可用该模型；在 `~/.gemini/config/mcp_config.json` 中确认已设置 `COPILOT_MODEL=gpt-6-astra`，或通过 `list_copilot_models` 查看账号可用模型目录。 |
| `spawn copilot ENOENT` | MCP 子进程未继承到 `copilot` 所在目录；确保 `mcp_config.json` 中已设置 `COPILOT_MCP_BIN` 绝对路径。 |
| 新安装的插件或 MCP 环境变量未生效 | 在 Antigravity 桌面端或 VS Code 中**新开一个对话**（必要时 Reload Window）。 |
| `Session "..." is bound to ...` | 同名 `session` 已绑定其他目录；换新 session 名或调用 `forget_copilot_session`。 |
| 排查某次调用为何失败 | 查看本地账本 `~/.copilot-mcp/ledger/attempts/<id>/` 中的 `start.json` 与 `end.json`。 |
| Windows 运行 `python` 无输出 | `PATH` 中命中了 `WindowsApps\python.exe` 空占位符；执行 `.\scripts\install.ps1 -FixPythonPath` 或在 Windows「应用执行别名」中关闭 Python 别名。 |
| 升级上游 `copilot-mcp` | 进入 `copilot-mcp` 目录执行 `git pull && npx -y pnpm install --frozen-lockfile && npx -y pnpm build`。 |
