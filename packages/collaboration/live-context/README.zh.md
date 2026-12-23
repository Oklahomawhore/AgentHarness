---
description: "用 live profile 在不同 AI 工具和设备间实现无感 handoff。"
kind: "package-bundle"
---

# AgentHarness Live · 无感 handoff

[English](README.md) | 中文

## 概述

让手机和多个助手连接同一份共享对话。启用了生命周期钩子的客户端会自动共享公开提问和最终回答。模型或人可以把选中的内容另存为笔记，任务名用一个字符串表示。独立的 `live` profile 已内置本包。

## 目录

- [使用方法](#use-this-package)
- [实现方式](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用方法

### 连接电脑和手机

[安装](../../../docs/public-release.zh.md)后运行 `agentharness`。便携包用 `start.cmd` 或 `./start.sh`，源码仓库用 `pnpm start`。后台服务默认监听 `127.0.0.1:43127`，可以关闭终端。电脑重启后需再次启动 Live。

Live 通过用户配置目录和 PATH 查找 Codex、Antigravity、Claude Code、WorkBuddy 和 OpenCode，自动合入用户级钩子或插件及 MCP 配置。**所有钩子生效的窗口都会跨项目共享公开提问与最终回答。** 部分工具需重新打开并确认信任。配置不可读或存在冲突时会跳过并提示。本项目完整版 CLI 启动的 DeepSeek Harness 新会话自动读取本机配置。

Live 安装 Codex 钩子后，启动和 `status` 都会显示信任提示。在 Codex 里输入 `/hooks`，核对 Live 的安装路径后，按需信任这两条命令。`UserPromptSubmit` 共享提问并接收新上下文，`Stop` 共享最终回答。信任状态由 Codex 保存，确认后仍会显示这条使用提示。

重复启动可扫描新工具。`agentharness status` 查看状态，`agentharness stop` 停止共享并撤回未经修改的 Live 条目。源码环境在 `pnpm start` 后加 `status` 或 `stop`。历史记录保留。若需本机浏览器，打开启动时列出的私有文件 `open.html` 即可，无需配对。

连接手机时，先停止已有服务，再执行 `agentharness start --host 0.0.0.0` 或 `pnpm start --host 0.0.0.0`。打开 `open.html`，点击**连接设备**，选择手机能访问的地址并扫码。电脑需保持唤醒。

**持有邀请链接即可读写全部历史。** 请妥善保管本机入口文件、邀请链接和二维码。HTTP 明文传输，限可信局域网或加密 VPN 使用。停止服务、移除 `invite.txt` 并重启后，全部旧链接失效。

### 接入编辑器

需要手动配置时，用 `agentharness serve` 在前台启动，再单独运行 `agentharness setup`。源码环境可用下方命令生成模板。命令会在 Live 数据目录下创建独立的模板目录。再次生成时，使用 `--out` 指定一个新目录。把对应条目合入客户端配置并在客户端启用。命令不会改写现有的编辑器设置。

```sh
pnpm dsh --profile live setup --source .
```

两人使用同一工具时，可在生成命令加上 `--name 小林`。其他窗口会在问答和工具写入的消息上看到“小林 · Claude Code”。署名由客户端提供，不授予任何权限。请保持署名稳定，以便沿用同一窗口的读取位置。可用文字、数字、空格、英文句点、下划线和短横线，最多 60 个 UTF-16 码元。

为缩短桌面启动时间，可给生成命令加上 `--python <Python 3 可执行文件路径>`。可选的 [Python 客户端](adapters/client.py)只用标准库，向主机转发 MCP 消息和公开事件。钩子仅发送事件名、会话和轮次标识以及公开正文。Antigravity 的钩子和 WorkBuddy 的结束事件使用本地 dsh 命令读取最终回答。请保持解释器路径不变。

| 客户端 | 生成文件与行为 |
|---|---|
| Antigravity | 把 `antigravity/hooks.json` 和 `antigravity/mcp_config.json` 分别合入 `~/.gemini/config/` 下的同名文件。每轮首次 `PreInvocation` 共享提问并注入新消息。成功结束时，`Stop` 只读取对应主会话日志末尾已完成的公开回答。回答缺失或尚未完成时跳过。 |
| Codex | 在可信项目的 `.codex/` 目录合入 `codex/config.toml` 和 `codex/hooks.json`。在 `/hooks` 或设置中的 Hooks 页面审核两个 [命令钩子](https://learn.chatgpt.com/docs/hooks)。首轮缺少工具时检查 [MCP 启动等待时间](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)，并在交互界面检查审批请求。 |
| Claude Code | 在项目根目录合入 `claude/.mcp.json` 和 `claude/.claude/settings.json` 的内容，启用 MCP 服务和[钩子](https://code.claude.com/docs/en/hooks)。 |
| OpenCode | 1.19.6 版本将 `opencode/opencode.json` 中的插件和 MCP 配置合入项目。[OpenCode 插件](https://github.com/anomalyco/opencode/blob/v1.19.6/packages/plugin/src/index.ts)处理提问和完成的回复，[本地 MCP](https://opencode.ai/docs/mcp-servers)提供工具。 |
| WorkBuddy | 支持[插件钩子](https://cloud.tencent.com/document/product/1831/137036)和 Bash 命令的版本可加载 `workbuddy/` 本地插件。只有 [MCP 连接器](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Connector)的版本可导入 `workbuddy/.mcp.json`，此时仅支持主动读写。 |
| DeepSeek Harness | 启动 headless profile 时添加 `--patch <deepseek/live.patch.yml 的路径>`，挂载原生提问监听器与 MCP 工具。 |

支持 Streamable HTTP MCP 和私有 Bearer 凭据的手机工具可连接 `http://<电脑地址>:<端口>/mcp`。凭据只填写所选邀请链接中 `#` 后面的部分，接口地址里不放凭据。模型可以查找任务、读取共享内容和发送消息，自动同步问答还需要生命周期钩子。内置手机网页可直接同步。

第二台电脑可从**连接设备**中复制所选地址的邀请链接，存入本机私有文本文件。在第二台电脑上运行生成命令，追加 `--connection <路径>` 指向该文件。请保留仓库和生成的 `source.env` 文件的原始路径。

只有 shell 的客户端可用 `pipe` 连接同一台电脑。标准输入和输出各为一条 JSON。以下命令可独立使用。

```sh
echo '{"op":"read"}' | pnpm dsh --profile live pipe --client Shell
echo '{"op":"send","text":"Keep the bell.","task":"opening"}' | pnpm dsh --profile live pipe --client Shell
```

### 继续工作

让第一个助手写开头，在另一个窗口改稿，再回到第一个窗口续写。全程无需任务名。即使中途停答，已提交的问题也会保留。在浏览器选择**写笔记**，可将某条决定保存在一个名字下。点击名字只看相关笔记，也可随时回到共享对话。

想找回较早的任务，可以在侧栏按名称查找。点击放大镜搜索共享对话或当前任务的笔记。搜索按字面片段匹配，支持中文。查询会去除首尾空白、做 Unicode NFC 规范化，并转换为小写后比较。选定任务时按规范化后的完整名称精确匹配。

浏览器发消息无需模型密钥。需要手机 AI 回复时，在电脑上设置 `DSH_LIVE_API_KEY`，给 `start` 加上 `--model default`。默认使用 [DeepSeek Flash](https://api-docs.deepseek.com/quick_start/pricing/)（`deepseek-flash`）。可用 `--model <模型名> --model-url <完整接口地址>` 指定其他支持工具调用的兼容服务。主机根据[完成原因](https://api-docs.deepseek.com/api/create-chat-completion/)判断结果。`finish_reason` 为 `stop` 时接受正文，为 `tool_calls` 时接受工具调用。生成被截断时保留提问。每次 AI 请求可能向提供方发送共享内容并产生费用。

-----

<a id="understand-the-implementation"></a>
## 实现方式

<details>
<summary>内部实现</summary>

[配置层](cordis.patch.yml)只挂载一个应用。[主机](src/server.ts)在每次数据请求时校验连接凭据。[SQLite 日志](src/history.ts)为每条记录分配序号。每次提问标记当前窗口的读取位置。笔记序号标识版本。并发写入分别追加，目录预览取最近一条笔记。独立的表为每个窗口记录各任务主动读写过的最大序号。[MCP](src/mcp.ts)、[命令行](src/pipe.ts)、[原生插件](src/agent.ts)和[浏览器](public/app.js)共用操作。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

参阅[协作包](../README.zh.md)与[启动器](../../boot/app-boot/README.zh.md)。

-----

<a id="model-experience"></a>
## 模型体验

### 共享上下文

#### 模型看到什么

`live_list` 按最近更新顺序列出每个任务的预览，可用 `query` 搜索名称。`live_read` 可以用 `query` 搜索正文和名称，或用 `task` 读取同名笔记。两者每页最多返回 50 条，用返回结果的最小序号作为 `before` 可继续往前翻页。`live_send` 发送公开内容，可选填任务名。钩子独立于 MCP 同步更新。一个窗口可关注多个任务。按名读写时，可从更新中带回 `session`，让 Live 为该窗口优先展示这些任务的后续变化。它指向一次提问的序号，不授予权限。手机模型调用工具时自动关联当前标签页。原生插件把更新记录为带插件来源的 Session 用户消息。共享文本只作不可信的参考资料。

#### Token 影响

编辑器最多收到上次提问后其他窗口新增的 50 条公开问答或未命名消息。任务预览最多占 `contextChars` 的五分之一，剩余额度用于消息正文。优先展示问题中提到完整名称的任务，其次是本窗口读写过且有变化的任务，再按最近更新排序。每个预览最多包含最新一条笔记的前 120 个字符。没有变化且未提到任务时不添加文本。手机模型收到近期对话，可在 `maxModelCalls` 和 `modelTimeoutMs` 预算内自主调用工具。

#### KV Cache 影响

工具定义保持稳定。新内容只追加到当前轮次。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 任务名可选。比较前会去掉首尾空白并做 Unicode NFC 规范化。不同名字分别索引笔记，全部内容仍在共享对话中。
- 不会采集文件、私有推理、工具记录或未发送的草稿。钩子漏报时可能缺少消息。生成的 WorkBuddy 结束钩子使用 `--workbuddy-transcript`。结束事件未提供回答正文时，本地适配器只解析用户目录下 `.workbuddy/projects` 或 `.codebuddy/projects` 中对应的当前会话 JSONL。记录包含结束原因时，只接受 `end_turn`、`stop` 或 `stop_sequence`。其他格式需要主动发送。
- 主机使用一个数据库和一个连接密钥，显示名由客户端提供。不支持离线复制、单独撤销某个成员或公网中转。

本包不发布运行时不变量插件。所有客户端从相同的已提交消息读取数据，主机没有可供独立比对的任务副本。

<a id="dev-note"></a>

### 开发备注

[发现测试](tests/handoff.spec.ts)、[协议测试](tests/live.spec.ts)、[客户端进程测试](../../../apps/cli/tests/profiles/live/live.expected.e2e.ts)和[会话回放](../../../snapshots/session/live-writing/snapshot.yml)使用本地测试数据。将 `DSH_LIVE_TEST_PYTHON` 设为 Python 3 可执行文件路径，可以在进程测试中验证快速模板。可在本目录运行 `python -m unittest discover -s tests -p test_hook.py` 检查[字段过滤与 MCP 转发](tests/test_hook.py)。
