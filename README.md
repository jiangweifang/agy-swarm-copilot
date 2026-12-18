# agy-copilot-patch (`copilot-director` v2.0.0)

Antigravity（AGY）轻量补丁与插件包：让 **Antigravity 作为极简、省额度的总导演**，通过官方 GA SDK **`@github/copilot-sdk`**（零 MCP 服务器依赖）直接驱动 **GitHub Copilot** 完成代码阅读、开发实现、编译测试闭环、只读代码审查、对抗式设计评审以及对齐原生 `/swarm` 的多 Worker 并发协作。

---

## 核心特性（v2 零 MCP 架构）

1. **零 MCP 依赖**：不再需要克隆、编译或注册第三方 `unveroleone/copilot-mcp`，也不再污染全局 `mcp_config.json`。单一 CLI 运行器 `scripts/copilot-run.mjs`（-> `dist/cli-runner.js`）直接封装 `@github/copilot-sdk`（内置官方 Copilot 运行时）。
2. **双模式统一入口**：
   - **`/copilot`（轻量直连模式）**：单轮任务、只读代码审查、只读对抗式评审、有界修复与 Session 续跑（`createSession` / `resumeSession`）。
   - **`/swarm-copilot`（原生 `/swarm` 对齐模式）**：完整使用原生 `swarm`、`swarm_pane`、`swarm_monitor`、`workspace: "share"`，每个 Worker 通过 `copilot-run.mjs` 调用 Copilot。
3. **运行时 `--allow-path` 目录硬隔离**：写权限 Worker 可通过 `--allow-path "<owned-dir>"` 在 `onPermissionRequest` 运行时强制限制写入范围；只读审查/验证省略 `--allow-tool` 即可硬拦截一切文件写入与破坏性 Shell 命令。
4. **极致节省 AGY 额度**：禁止 AGY 在本地大面积读代码、写万字方案、反复跑构建测试；重活与修复闭环全部交给 Copilot，只回传极简结构化摘要。

---

## 目录结构

```text
agy-copilot-patch/
├── README.md
├── LICENSE
├── docs/
│   └── migration-guide.md                 # 详细跨机迁移、SDK 架构说明与排错手册
├── scripts/
│   ├── install.ps1                        # Windows 一键安装 / 升级脚本
│   └── install.sh                         # macOS / Linux 一键安装 / 升级脚本
└── plugins/
    └── copilot-director/                  # 标准 Antigravity Plugin（通过 agy plugin validate --strict）
        ├── plugin.json                    # v2.0.0
        ├── package.json                   # 唯一运行时依赖：@github/copilot-sdk ^1.0.34
        ├── tsconfig.json
        ├── README.md
        ├── rules/
        │   └── AGENTS.md                  # 极简常驻路由规则
        ├── src/
        │   ├── permissions.ts             # 只读模式 / --allow-path 目录隔离 / 危险命令拦截
        │   ├── engine.ts                  # CopilotClient、Session 持久化、abort 与附件支持
        │   ├── cli-runner.ts              # 统一 CLI 入口
        │   └── permissions.test.ts        # Vitest 单元测试
        ├── scripts/
        │   └── copilot-run.mjs            # 极简启动器（调用 dist/cli-runner.js）
        └── skills/
            ├── copilot/SKILL.md           # /copilot 直连入口（状态/代码审查/对抗评审/修复/续跑）
            └── swarm-copilot/SKILL.md     # /swarm-copilot（原生 /swarm 对齐 + --allow-path 隔离）
```

---

## 快速安装（迁移到新电脑）

### 前置条件
1. **Node.js 20+**（`>=20.19.0`）与 **Antigravity**（桌面端 / IDE / VS Code / `agy` CLI）。
2. 已完成 **GitHub Copilot CLI 登录**（无需 `pnpm`，无需第三方 MCP 仓库）：
   ```bash
   npm install -g @github/copilot
   copilot login
   ```

### Windows 一键安装
```powershell
git clone <你的仓库地址> agy-copilot-patch
cd agy-copilot-patch
.\scripts\install.ps1
```

可选参数：
- `-Link`：使用目录联接（Junction）链接插件目录，后续 `git pull` + `npm run build` 即可原地生效
- `-FixPythonPath`：将 `C:\ProgramData\miniconda3` 前置到用户 `PATH`（避免命中 WindowsApps 空壳）

### macOS / Linux 一键安装
```bash
git clone <你的仓库地址> agy-copilot-patch
cd agy-copilot-patch
chmod +x scripts/install.sh
./scripts/install.sh
```

可选参数：`--link`。

> 安装脚本会自动清理遗留的全局 `copilot` MCP（若存在）、在 `plugins/copilot-director` 中执行 `npm install && npm run build`、同步插件到 `~/.gemini/config/plugins/copilot-director/` 并运行 `agy plugin validate --strict`。完成后在 Antigravity 中**新开一个对话**即可生效。

---

## 日常使用速查

| 场景 | 触发方式 |
| --- | --- |
| 自然语言委托 / 审查 / 挑刺 | `/copilot` 或直接说：“让 Copilot 审一下这次改动”、“找 Copilot 做对抗评审”、“把这个 bug 丢给 Copilot 修” |
| 多模块并发开发 | `/swarm-copilot`（启动原生 Swarm：`plan.json` + `monitor` + `--allow-path` 隔离的 Copilot Worker，不替换原生 `/swarm`） |
| 续跑上次任务 | 复用同一 `--session` 自动恢复上下文；或使用 `--reset-session` / `--forget-session <name>` 重置 |

详细迁移步骤与排错指南见 [docs/migration-guide.md](docs/migration-guide.md)。
