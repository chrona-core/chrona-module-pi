# pi 源码与检查

本仓库维护应用源码及应用私有测试。Chrona 主仓只提供通用 kernel、宿主、CLI、SDK 与合同；不再保存应用源码、应用共享业务包或固定应用副本。应用间组合测试放在拥有者的 `integration/`，使用同级 `chrona-module-*` checkout；通用 kernel/宿主测试依赖使用同级 `Chrona/` checkout。这些路径用于开发组合，不是自动安装或运行应用的入口。

`adapter/` 是 Pi RPC、completion、transcript、会话恢复、扩展资源和测试的源码。`bun build.ts` 将 adapter 和用到的 Chrona 私有源码编入发行制品，并按实际输出生成材料记录。源码构建和测试需要开发环境解析同级 Chrona 的通用包及 SDK。发行包用冻结的 `bun.lock` 从 npm 安装 Zod，运行时由宿主提供 `chrona` SDK。

`host.ts` 从应用私有数据目录的 `pi-host.json` 读取启动配置。设置绝对 `command`；旧配置中的 `agentUrl` 可保留，Run 工具通过 SDK 委托执行；可设置 `agentDir`、`expectedVersion`、`model`、`resourcesFile`、`webExtension`、`browserExtension`、`workspaceRoot`。Chrona/浏览器扩展默认取本应用 `adapter/resources/`，`processHelper` 默认取通用宿主给出的 `CHRONA_PROCESS_HELPER`。可选 `environment` 只接收 `PI_MODEL_ENVIRONMENT_KEYS` 列出的 Pi 模型环境；包含凭据时此文件须由运行用户私有保存。配置文件应为 mode 600，不写入源码或日志。启动通过普通 ModuleEntry/sandbox；generation 与后代停止回执复用通用宿主能力。macOS 使用原生 guardian 验证本次活动 Pi 的进程组停止后结算，后续轮次从磁盘续接。重启对账仍要求持久后代停止回执。

普通会话、健康检查与模型目录自动探测实际安装版本，兼容 Pi 0.85.0 和 1.x（1.3.0 起），升级兼容版本无需同步修改 `expectedVersion`。支持原生工具搜索的 Pi 按 Chrona 模块分组延迟加载 Run 工具，0.85.0 使用直接注册。Completion 根据实际版本验证输出预算支持。受限委托仍保留 `expectedVersion` 的精确版本绑定（默认 1.5.2）。

Provider Kit 的 `src/drivers/pi/adapter/transcript-redaction.ts` 实现 transcript 截断前脱敏，复用通用日志文本脱敏原语。Pi 本地模块和远端 Daemon 共用同一份适配器与 `chrona-tools` 扩展源码。
