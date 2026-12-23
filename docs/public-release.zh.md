# Harness³ Live 发行

[English](public-release.md) | 中文

本文说明 [Oklahomawhore/harness3](https://github.com/Oklahomawhore/harness3) 的 Live 安装器、便携包和 npm 启动包。

## 用户安装

`npx --yes @sandboxbreak/agentharness` 下载该 npm 版本指定的归档，安装前校验 SHA-256。npx 需要 Node.js。macOS 和 Linux 还需 curl、tar 和 sha256sum 或 shasum。Windows x64 需要 PowerShell 和 tar。归档内含 Node.js、`dsh --profile live` 运行时、手机页面和客户端适配器。直接下载便携包时，可在解压目录运行 `./start.sh` 或 `start.cmd`。

Harness³ 安装器提供 `harness3` 命令。旧版 AgentHarness 使用 `agentharness`。运行 `harness3`，在后台监听 `127.0.0.1:43127` 并自动配置已安装的编辑器。`harness3 status` 查看状态，`harness3 stop` 停止共享并撤回未经修改的配置。在可信局域网或 VPN 中连接其他设备时，用 `harness3 start --host 0.0.0.0` 重启，打开私有的本机入口。持有邀请链接即可读写全部共享历史。各客户端的设置见 [Live 指南](../packages/collaboration/live-context/README.zh.md)。

## 自动发行

[发行工作流](../.github/workflows/agentharness-release.yml)在推送稳定版本标签 `vMAJOR.MINOR.PATCH` 时发布，要求标签指向的提交可从 `main` 到达。请按[分支协作流程](development.zh.md#agentharness-branch-workflow)为经过审查和验证的准确提交打标签。每次运行都从标签读取归档和 npm 版本。

[便携包工作流](../.github/workflows/agentharness-portable.yml)在 macOS arm64/x64、Linux arm64/x64 和 Windows x64 上构建。各平台通过本机回环地址安装刚生成的归档，检查手机页面，并通过生成的 MCP 命令读取另一客户端写入的笔记。五个平台全部通过后，发行任务把归档、安装器、npm 包、清单和 SHA256SUMS 上传到 GitHub Release 草稿，发布并核对附件名称。

如果已公开的 Release 缺少附件，可以手动运行同一工作流，填写成功的 tag run ID 作为 `repair_run_id`、稳定版本 tag 作为 `repair_tag`。修复任务先确认该版本已公开，再检出对应标签，用该版本的打包脚本处理五个平台的原始归档。随后重新生成 npm 启动包和校验文件，只上传缺失文件并核验附件名称。手动运行不会重新构建运行时，也不会发布新版本。

npm 启动包的安装器从 `https://github.com/Oklahomawhore/harness3/releases/download/v<version>/` 下载归档。要在本地生成待发布文件，可使用 `pnpm run pack:agentharness-portable` 构建的 Live 归档。

```sh
pnpm run stage:agentharness-npx -- \
  --artifact dist/agentharness-portable/agentharness-darwin-arm64.tgz \
  --out dist/agentharness-public-release \
  --base-url https://github.com/Oklahomawhore/harness3 --github
```

其他目标重复传入 `--artifact`。本地构建可通过 `AGENTHARNESS_RELEASE_VERSION` 指定发行版本，源码工作区包版本不变。静态托管时省略 `--github`。在可信局域网内，可用 `pnpm run serve:agentharness-portable` 通过 HTTP 分发安装器。私密的 Live 邀请需单独分享。

## npm 认证

GitHub Release 自动发布不需要个人令牌，使用工作流的 `GITHUB_TOKEN`。npm 用户 `sandboxbreak` 拥有 `@sandboxbreak` scope。更名后首次发布前，核对 npm 的 [Trusted Publisher](https://docs.npmjs.com/trusted-publishers/) 是否授权 `Oklahomawhore/harness3` 的 `agentharness-release.yml` 直接发布 `@sandboxbreak/agentharness`。npm job 具有 `id-token: write` 权限，不接收 `NPM_TOKEN`；将仓库变量 `AGENTHARNESS_NPM_PUBLISH` 设为 `true` 即可在版本 tag 触发时启用它。

npm job 在 GitHub Release 成功后下载已发布的原始 tarball，核验 SHA256SUMS，再以 provenance 和 `latest` tag 发布。版本已存在时，只有 registry 完整性与发布包一致才通过。npm 失败不会删除 GitHub Release，配置修复后可重跑失败 job。npm 扫描新发布的版本时，公开安装可能需要等待数分钟。认证规则见 [npm Trusted Publishing 文档](https://docs.npmjs.com/trusted-publishers/)。

## 源码公开

根目录 `.env` 仅供本地使用；`.env.example` 不含 API key。此公开仓库从全新的 Git 历史开始。导出其他源码工作区时，应撤销已泄露的凭据；从当前索引移除文件不会移除旧提交、标签或其他 ref。导出不含旧 Git 元数据的源码：

```sh
pnpm run export:agentharness-public
```

导出器从已跟踪和未被忽略的工作区文件创建新的 `dist/agentharness-public-source`，保留内部符号链接，排除环境文件和 Git 元数据，并拒绝识别出的凭据及与本地密钥完全相同的值。输出目录已存在时会拒绝执行。检查旁边的 audit JSON，在导出目录内初始化新仓库；不要推送原仓库的分支、标签或 mirror。启发式扫描不能替代全面密钥审计；此导出明确舍弃上游 Git 历史，同时保留许可证与署名文件。

内部验收仓库地址通过明确的环境变量提供。可选 Azure provider 工作流使用仓库变量 `DSH_PI_AI_OPENAI_BASE_URL`。上游 issue、社区、发行及文档链接仍指向上游；创建 GitHub 仓库后配置本分支的支持渠道和发行工作流。公开前检查已记录的诊断、浏览器快照、Agent Notes 和截图是否包含个人或业务信息。
