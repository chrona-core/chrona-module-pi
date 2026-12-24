# pi 源码与检查

本仓库维护应用源码及应用私有测试。Chrona 主仓只提供通用 kernel、宿主、CLI、SDK 与合同；不再保存应用源码、应用共享业务包或固定应用副本。应用间组合测试放在拥有者的 `integration/`，使用同级 `chrona-module-*` checkout；通用 kernel/宿主测试依赖使用同级 `Chrona/` checkout。这些路径用于开发组合，不是自动安装或运行应用的入口。

`build.config.ts` 声明运行入口、离线测试、两项扩展及许可证。按 README 使用标准构建命令生成独立包。

`settings.config.ts` 声明启动和模型参数。留空时从 PATH 查找 Pi，使用所选用户配置目录的默认值。宿主提供进程管理程序。操作回执和已接收任务的配置快照保存在 `provider` 数据树，凭据由 Pi 配置目录管理。

普通会话、健康检查与模型目录自动探测实际安装版本，兼容 Pi 0.85.0 和 1.x（1.3.0 起），升级兼容版本无需同步修改 `expectedVersion`。支持原生工具搜索的 Pi 按 Chrona 模块分组延迟加载 Run 工具，0.85.0 使用直接注册。Completion 根据实际版本验证输出预算支持。受限委托仍保留 `expectedVersion` 的精确版本绑定（默认 1.5.2）。

Provider Kit 的 `src/drivers/pi/adapter/transcript-redaction.ts` 实现 transcript 截断前脱敏，复用通用日志文本脱敏原语。Pi 本地模块和远端 Daemon 共用同一份适配器与 `chrona-tools` 扩展源码。
