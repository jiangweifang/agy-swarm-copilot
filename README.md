# agy-copilot-patch

Antigravity（AGY）轻量补丁与插件包：让 **Antigravity 作为极简、省额度的总导演**，通过上游 [`unveroleone/copilot-mcp`](https://github.com/unveroleone/copilot-mcp) 无缝调度本机 **GitHub Copilot CLI** 完成代码阅读、开发实现、编译测试闭环、只读代码审查、对抗式设计评审与多 Session 并发 Swarm。

灵感与架构融合：
- **底层桥接**：原版未修改的 [`unveroleone/copilot-mcp`](https://github.com/unveroleone/copilot-mcp)（MCP stdio + 命名持久化 Session + 审查账本）
- **调度体验**：借鉴 [`vacuityv/codex-plugin-antigravity`](https://github.com/vacuityv/codex-plugin-antigravity) 的“薄转发器（Thin Forwarder）+ 目标导向提示词 + 多模式评审/救援 + Antigravity Plugin 打包”模式

---

## 核心设计原则

1. **极致节省 AGY 额度**：禁止 AGY 在本地大面积读代码、写万字方案、反复跑构建测试；把重活和编译修复闭环全部交给 Copilot CLI，并要求 Copilot 只回传极简结构化摘要。
2. **严格遵守更新边界**：
   - **不修改** `copilot` CLI 本体；
   - **不修改** 上游 `unveroleone/copilot-mcp` 源码（随时可 `git pull` 无冲突更新）；
   - 所有定制均收敛在本仓库的 `plugins/copilot-director/` 插件层与用户全局 `mcp_config.json` 中，插件内**不含任何本机绝对路径**。

---

## 目录结构

```text
agy-copilot-patch/
├── README.md
├── LICENSE
├── docs/
│   └── migration-guide.md                 # 详细跨机迁移与排错手册
├── scripts/
│   ├── install.ps1                        # Windows 一键安装 / 迁移脚本
│   └── install.sh                         # macOS / Linux 一键安装 / 迁移脚本
└── plugins/
    └── copilot-director/                  # 标准 Antigravity Plugin（通过 agy plugin validate --strict）
        ├── plugin.json
        ├── README.md
        ├── rules/
        │   └── AGENTS.md                  # 极简常驻路由规则
        ├── agents/
        │   └── copilot-worker.md          # 薄转发子代理（支持 Workspace:"share" 隔离并发）
        ├── scripts/
        │   └── copilot-run.mjs            # 原生 Swarm worker 用的零依赖 Copilot CLI 封装器
        └── skills/
            ├── copilot/SKILL.md           # 自然语言主入口（审代码 / 对抗评审 / 救援 / 并发）
            ├── copilot-prompting/SKILL.md # 提示词塑形（disable-slash-command: true）
            ├── copilot-review/SKILL.md    # /copilot-review（只读 diff 审查，原样输出 + triage）
            ├── copilot-adversarial/SKILL.md # /copilot-adversarial（只读对抗式设计挑刺）
            └── swarm-copilot/SKILL.md     # /swarm-copilot（完整对齐原生 /swarm：plan.json + monitor + Copilot CLI）
```

---

## 快速安装（迁移到新电脑）

### 前置条件
1. 已安装 **Node.js 20+**、**Git**、**Antigravity**（桌面端 / IDE / VS Code / `agy` CLI）。
2. 已安装并登录 **GitHub Copilot CLI（1.0.73+）**，且已在 `https://github.com/settings/copilot` 开启 CLI 访问：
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
- `-Model "gpt-6-astra"`：指定默认 `COPILOT_MODEL`（默认 `gpt-6-astra`）
- `-Link`：使用目录联接（Junction）链接插件目录，后续 `git pull` 即可原地生效
- `-SkipMcpBuild`：本机已装好 `copilot-mcp` 时跳过克隆与编译，仅安装插件
- `-FixPythonPath`：将 `C:\ProgramData\miniconda3` 前置到用户 `PATH`（避免命中 WindowsApps 空壳）

### macOS / Linux 一键安装
```bash
git clone <你的仓库地址> agy-copilot-patch
cd agy-copilot-patch
chmod +x scripts/install.sh
./scripts/install.sh
```

可选参数：`--model gpt-6-astra`、`--link`、`--skip-mcp-build`。

安装完成后，在 Antigravity 桌面端或 VS Code 中**新开一个对话**即可全局生效。

---

## 日常使用速查

| 场景 | 触发方式 |
| --- | --- |
| 自然语言委托 | 直接说：“让 Copilot 审一下这次改动”、“把这个 bug 丢给 Copilot 修”、“找 Copilot 给个第二意见” |
| 只读代码审查 | `/copilot-review`（原样呈现 Copilot 审查意见，不弱化、不私自改代码） |
| 对抗式设计评审 | `/copilot-adversarial`（专查隐含假设、并发、权限、回滚与数据丢失风险） |
| 多模块并发开发 | `/swarm-copilot`（启动原生 Swarm：`plan.json` + `monitor` + 并发 Copilot CLI worker，不替换原生 `/swarm`） |
| 续跑上次任务 | 说“继续 / 应用第一个修复”即可自动复用原 `session` 上下文 |

详细迁移步骤与排错指南见 [docs/migration-guide.md](docs/migration-guide.md)。
