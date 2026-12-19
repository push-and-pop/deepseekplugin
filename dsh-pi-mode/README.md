# Pi 模式（dsh-pi-mode）

为 DeepSeek Harness（DSH）提供的 **Pi 模式**：一个受 [earendil-works/pi](https://github.com/earendil-works/pi) 启发的精简编码预设，同时真正挂载 DSH 的协作能力。

它不是“只有极简提示词”的 Pi 复刻，也不是内置 Standard 的改名：

- **保留 Pi 的轻量交互**：精简 persona、原生工具调用、核心文件/搜索/shell 工具、按需 skills、AGENTS.md、上下文压缩。
- **补齐 DSH 协作**：原生子智能体（含 fork/消息控制）、计划模式（`/plan`）、todo、持久 goals、workflow、提问与后台任务控制。
- 提示词仍只保留 persona 与已挂载能力的说明；工具面通过 preset 级 allowlist 精确收口，其他模式不受影响。

主要针对本机 **DSH 0.3.0-rc.3 / desktop profile** 实现并验证。它使用了该版本的 prompt assembly 与 `tools.setHosts()` 契约；升级 DSH 后应先运行测试并用新会话重新验证。

## 组成

| 层 | 实现 |
| --- | --- |
| 系统提示词 | `pi-prompt-v2.mjs` 收窄组装结果：只保留 persona（并追加 `Your working directory is <cwd>.`）与非空的能力说明段 |
| 核心工具 | `read`、`read_image`、`write`、`edit`、当前平台的 `bash`/`pwsh`、`grep`、`glob`、`skill` |
| 协作工具 | 三个委派路由与控制工具、`workflow`、`get_goal`/`create_goal`/`update_goal`、`todo_write`、`ask_user_question`、`exit_plan_mode`、后台任务控制 |
| 项目与技能 | 宿主 `agent-instructions` 以 user 消息送达 DSH/项目 AGENTS.md、CLAUDE.md；`skill-filesystem` + `tool-skill` 提供 skills 目录与按需加载 |
| 压缩 | `compaction-basic`、`command-compact`、`tool-result-pruner`（阈值 8192，头 4096 / 尾 1024 字符，与 Standard 一致） |
| 工具可见性 | `pi-tools-allowlist.mjs` 在 Pi preset generation 上安装 `PiToolView`，对目录和查找同时应用 allowlist |

## 提示词：短，但不让协作能力失声

`pi-prompt-v2.mjs` 注册 `system-prompt/assemble` 前置监听器，只保留：

1. persona 段（`deployment:persona-prefix`，兼容历史拼写）；
2. 已挂载能力自己产生且当前非空的说明：`plan:policy`、`plan:status`、`tool:subagent`、`tool:goal`、`tool:workflow`、`tool:jobs`；
3. persona 末尾的工作目录行。

Harness identity、通用 host 工具说明、未挂载能力说明等会被过滤掉。非系统通道原样通过：runtime context、AGENTS.md/CLAUDE.md 消息、skills 目录与加载结果不在这里改写。若找不到 persona，会保持原提示词并只警告一次，而不是发送空系统提示。

因此计划模式激活时才出现的 `plan:policy`/`plan:status` 会保留；未挂载能力若产生同名段，也不会凭空进入提示词。`todo_write` 不单独贡献说明段，它的行为由工具 schema 描述。

## 工具面：真正的 allowlist，不是事后 deny mask

`pi-tools-allowlist.mjs` 不是给每个 Agent 追加 `tools.restrict({ deny })`，而是在 Pi preset 生成作用域中调用：

```js
ctx.tools.setHosts(new PiToolView(resolveAllowedTools(config)))
```

`PiToolView` 的 `getAll(scope)` 与 `get(name, scope)` 会把 `tools.setHosts()` 提供的 live root view 按 allowlist 过滤；允许项保留原始 definition identity，未列入项对目录和查找都不可见。该 host view 由 preset generation 持有，并随其自动清理，不修改其他预设或 DSH Host。

这样做的原因来自实测的 rc.3 行为：

- `Agent.ctx.tools.restrict()` 只影响 inherited tools；`cua_run_code` 注册在 Agent 自己的 scope 上，始终不服从该 mask。
- 第一轮推理在 `system-prompt/assemble` 之前就已捕获工具列表，因此在 assemble 监听器里安装 mask 会晚一轮才生效。
- preset generation 的 tools host view 会编制到该 generation 的所有 Agent 视图（包括 Agent 自己 scope 上的工具），所以第一轮就准确生效，并且子智能体继承同一过滤。

`DEFAULT_ALLOWED_TOOLS` 共 25 个名字（见 YAML 的 `allowedTools`）：

- 核心：`read`、`read_image`、`write`、`edit`、`bash`、`pwsh`、`grep`、`glob`、`skill`；
- 子智能体：`subagent`、`subagent_strong`、`subagent_fork`、`send_message`、`list_agents`、`wait_agent`；
- 计划/目标/流程：`exit_plan_mode`、`get_goal`、`create_goal`、`update_goal`、`workflow`、`todo_write`、`ask_user_question`；
- 后台任务：`job_output`、`job_list`、`job_kill`。

`bash` 和 `pwsh` 都列入 allowlist，但 YAML 按平台只挂载其中一个；`exit_plan_mode` 由 `dsh-plan-mode` 决定何时真正注册。因此**名字总数不等于当前可见工具数**：在 Windows 新会话的首轮，主机实际注册 23 个（`bash` 未挂载，`exit_plan_mode` 尚未披露）。

本机 profile 其他插件注册的 `codex_image_generate`、`codex_subscription_preferences`、`cua_run_code`、`load_workspace_dependencies` 不在 allowlist 中，从**第一轮**请求起就不出现；其余未来工具也不会自动放进 Pi。

## 已挂载的协作能力

### 子智能体

- `subagent`：便宜的固定路由，本机指向 `agentrouter` / `deepseek-v4.1-flash`，适合简单、机械任务。
- `subagent_strong`：不写固定 `agentOptions`，继承父 Agent 当前模型，适合更复杂任务。
- `subagent_fork`：fork 当前上下文继续工作。
- `send_message`、`list_agents`、`wait_agent`：与子智能体通信、枚举和等待。`dsh-tool-subagent-control` 的 `interrupt` 关闭，没有暴露 `interrupt_agent`。

三个委派路由都显式设置 `maxDepth: 1`：Pi 根会话可以派生子智能体，子智能体不能再向下委派。宿主 `maxActiveSubagents` 保持为 1，因此**一次只有一个活跃子智能体**；工具提示中的“并行委派”在本机是排队/串行执行的，需要先等待前者或按其实际结果继续。

### 计划模式

挂载安装版 rc.3 的 `dsh-plan-mode`。新会话可用 `/plan` 进入、`/plan off` 离开；计划阶段会得到 `plan:policy`/`plan:status` 提示词，并通过 `exit_plan_mode` 提交待批准计划。Pi 的 persona 也要求计划未获批准前不要实施。

`exit_plan_mode` 已在 allowlist 中，所以不会像旧 deny 方案那样把它一起挡掉。是否可见由宿主决定：新 Pi 会话首轮不可见；进入计划模式后动态出现。宿主用会话级 `entered` 记录是否曾进入过计划模式，离开后该工具仍可能留在目录中（这是 host 的缓存稳定性设计），**是否可调用仍以 plan-mode handler 的状态为准**；不要只看工具是否列出。

### todo、goals、workflow 与其他

- `todo_write`：跟踪多步实施工作；`allowParallelInProgress: true` 允许并行进行中的项。提示词建议实施阶段使用，计划本身放入 `exit_plan_mode`。
- `goals`：`/goal` 命令加 `get_goal` / `create_goal` / `update_goal`。仅用于需要跨轮持续完成的实质目标；`update_goal` 在目标未真正完成时不能标完成。
- `workflow`：挂载 `dsh-workflow-ptc` 作为后端，但 Pi 工具面不暴露 PTC 的 `run_code`。`maxConcurrentAgents: 1` 表示脚本里的并行工作也是串行的。只应在用户明确要求 workflow 或大型多代理编排时使用。
- `ask_user_question`：仅用于需要用户决定或无法从仓库判断的事项。
- `job_output` / `job_list` / `job_kill`：查看、枚举、终止后台任务，覆盖可后台运行的 workflow 等。

**未挂载**：`run_code`/PTC 呈现、MCP 的 `tool_activate` 分页、`web`、Ralph、agent-team，以及梁神模式的 fact register、working-context 行。它们不会因为 profile 中存在全局插件就漏进 Pi。

## 启用与使用

本机已以 `link:F:/deepseekplugin/dsh-pi-mode` 安装在 `desktop` profile（插件 `include:preset-pi`）。也可在插件页选择本目录启用。

启用或更新插件后**新建会话**，在模式选择器中选择 **Pi**。已有会话保持原预设；若模式选择器仍是旧 roster，先离开新会话页再进入，或重启 DSH 后新建会话。

YAML 中 prompt 与 tools 两行使用绝对 `file:///` URL 指向本目录。若移动目录，需同步修改这两行，并让 profile 重新组合插件。

## 文件与测试

- `package.json`：bundle 清单、导出与插件描述。
- `cordis.patch.yml`：`preset-pi` 声明、提示词/collaboration/compaction 子插件与 allowlist 配置。
- `presets/pi/pi-prompt-v2.mjs`：系统提示词收窄与工作目录行。
- `presets/pi/pi-tools-allowlist.mjs`：`PiToolView`、`DEFAULT_ALLOWED_TOOLS`、配置校验与 `tools.setHosts()` 安装。
- `tests/pi-prompt.test.mjs`、`tests/pi-tools.test.mjs`：提示词筛选、allowlist/实时动态披露、definition identity、生命周期/清理、apply 安装与清单一致性。
- `locale/en.json`、`locale/zh.json`、`icon.svg`：插件展示元数据与原创 π 图标。

运行测试（Node 24）：

```powershell
cd F:\deepseekplugin\dsh-pi-mode
node --test tests/pi-prompt.test.mjs tests/pi-tools.test.mjs
```

本机最终一次运行：**16 项全部通过**。

## 本机实测结果（2026-12-17，DSH 0.3.0-rc.3 / desktop）

- **首轮工具面**：新 Pi 会话的第一个 `request/header` 是 23 个工具；不含 `exit_plan_mode`（当时未进入计划模式）、不含 `bash`（Windows 未挂载）、不含 4 个全局 extras。`read` 实际读取 `package.json` 版本成功，模型回复 `1.0.0`。
- **提示词**：初始系统消息 3836 字符；保留的 section 为 `deployment:persona-prefix`、`tool:jobs`、`tool:goal`、`tool:workflow`、`tool:subagent`。没有 cua/image/computer-use 说明，也没有未激活的 `plan:*` 段。
- **计划模式**：发送 `/plan Reply with the single word PLAN-OK. Do not use any tools.` 后 UI 显示 `Plan mode on. Use /plan off to leave.`；下一次 header 变为 24 个并新增 `exit_plan_mode`，系统消息出现 `plan:policy` 与 `plan:status`，模型回复 `PLAN-OK`。随后 `/plan off` 使 UI 显示 `Plan mode off.`，再下一轮回复 `OK`。
- **真实子智能体**：在修正 cheap route 的模型 id 后，新 Pi 会话调用 `subagent`（name `ping-agent`），再调用 `wait_agent` 得到 `{"timedOut":false}`；子会话首轮同样是 23 个工具并回复 `PING`，父会话最终回复 `PARENT:PING`，UI 显示子智能体 1 个。这验证了派生、继承工具面和结果回传，而不只是“工具在列表里”。
- **真实 todo**：同一父会话调用 `todo_write`，写入 `{content: "Verify Pi tools", status: "completed"}`，随后回复 `DONE`，UI 显示 1 项已完成。
- **纯函数单测**：16/16 通过，覆盖提示词、子插件清单、allowlist 动态披露、隐藏工具查找、按原 identity 转发、自定义 allowlist、根视图生命周期与 `apply()` 安装。

### 验证边界

未做逐项真实模型端到端验证：`subagent_strong`/`subagent_fork` 实际派生子任务、workflow 实际运行、goal 的创建/续轮/完成、`ask_user_question`、后台 job 操作、skills/AGENTS.md 的最终注入，以及上下文压缩触发。它们在 YAML 中已挂载、在工具目录/提示词段或配置测试中有支持，但不应把上面的首轮与协作探针结果外推为这些路径全部实测通过。

## 已知边界与许可

- 这是面向本机的 bundle；cheap `subagent` 的默认模型 id `agentrouter/deepseek-v4.1-flash` 必须与 profile 的 provider 配置一致，否则子会话会在启动前报 “no configured model”。若复用本目录到其他 profile/机器，请同步修改 YAML 的 `agentOptions` 并确认该 provider 存在可用模型。
- 受宿主 `maxActiveSubagents: 1` 与 `maxConcurrentAgents: 1` 限制，不能把该 Pi 模式当作并行大量子代理的编排器。
- 该 preset 使用 rc.3 的 `system-prompt/assemble` 组装形状、`tools.setHosts()` 与 preset generation 生命周期，不应假设可原样加载到更早/更新版本。
- 本 bundle 为原创实现，MIT 许可。参考：[earendil-works/pi](https://github.com/earendil-works/pi)（极简编码理念）；[dsh-web / dsh-liangshen](https://github.com/zhu1090093659/dsh-web) 的预设声明、极简提示词与宿主注入思路（其插件本体 Apache-2.0，本 bundle 未复制其源码）；内置 DSH Standard 预设（MIT）的组合写法。
