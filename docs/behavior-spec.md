# Pi 预期表现表

> **规范依据**：本文件遵循 `Chrona/docs/specs/README.md` 中的预期表现表规范。只描述外部可观测行为，后续测试标题引用 `[PI-NNN]`。

- **模块 / 子系统**：`pi`
- **仓库位置**：`chrona-module-pi`
- **ID 前缀**：`PI`
- **最近核对**：2026-12-05（commit: `34af5f8`，含当前工作区未提交改动）

初版静态核对源码、公共合同与 `*.bun.test.ts` 的实际断言。`tested` 表示有明确对应且未跳过的断言。PI-025 已通过 Pi 1.8.0 与 `pi-subagents` 0.90.0 格式的 fixture 和 SDK 边界检查。

## 1. 职责范围与非目标

- **职责范围**：登记本地 Pi Provider，提供健康、会话启动、状态、注入、取消、释放、历史、原生 RPC、单次 completion 及配置和检查接口。配置采用普通 owner 工具及声明式 Settings，由 Web 渲染。另提供可选浏览器截图工具。
- **明确非目标（Out of Scope）**：Run 排队、审批策略、预算结算和对话页面由 kernel 或消费应用负责。共享 Pi 驱动与传输能力的细则见 `chrona-provider-kit/docs/behavior-spec.md`。
- **合同依据**：`module.json`、`schema.ts`、`registration.ts`、`application.ts`、`configuration.ts`，以及 Chrona `packages/contracts/src/steward/agent-provider.ts`、`local-runtime.ts` 中的 Provider 合同。

## 2. 核心功能预期表现表

| ID | 场景 / 前置条件 (Given) | 触发动作 (When) | 预期表现 (Then) | 异常 / 边界表现 | 验证层级与用例 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| PI-001 | 普通应用已激活 | 登记 Provider、查询 `health` | 登记 `pi`，协议 v1，声明会话、completion、native、图像、交互、恢复和实时历史能力；返回结构化健康状态。发行产物包含健康检查所需的默认扩展 | Pi 未配置或宿主不可用时仍可登记，`available:false`、`complete:false`，公开错误隐藏私有原因 | `Unit` `application.bun.test.ts` — `manifest is an ordinary pi app with structural kernel tools and owner settings`、`an optional unconfigured Pi application registers and reports unavailable health without leaking factory errors`；`Integration` `integration/agent-build-contract.bun.test.ts`（`[PI-001]`） | `tested` |
| PI-002 | 已激活应用及受路由约束的调用者 | 调用执行端点或 `configure` | 执行端点仅供 kernel，普通设置经已准入的 owner 调用 | 未获相应调用资格返回 `forbidden`，无启动副作用 | `Unit` `application.bun.test.ts` — `execution is kernel-only and settings require a routed owner call` | `tested` |
| PI-003 | 存在继承配置与可选 owner 覆盖 | `configure` 查看、写入或清除 | 返回 `config`、`revision`、`effective`、`form`；显式覆盖优先于宿主，再继承 Pi profile；清除恢复继承 | 无效替换返回 `invalid`，保留原保存结果；持久配置损坏显式失败 | `Unit` `configuration.bun.test.ts` — `profile defaults, host values, owner overrides and clear have explicit precedence`、`invalid Pi configuration replacements leave the previously saved revision readable`、`persisted corruption is explicit and does not silently restore defaults` | `tested` |
| PI-004 | 已有设置表单 | `settings` 读取、写入部分字段 | 返回版本 1 的字段、值及提示；省略字段保留，空字段恢复继承 | 无效 thinking 不覆盖已有设置 | `Unit` `application.bun.test.ts` — `settings deltas preserve omitted overrides and empty fields restore inheritance` | `tested` |
| PI-005 | 两个设置修改同时进行 | 并发写入不同字段 | 两个有效字段变更均保留 | 任一失败不得使已成功的独立修改丢失 | `Unit` 待实现及验证；`application.bun.test.ts` — `concurrent settings writes preserve both disjoint deltas` 当前为 `test.skip`，源码注释确认存在丢失修改 | `planned` |
| PI-006 | 已选择本地 profile | 调用 `models` | 返回经校验的模型选项及来源；无需执行模型 | 缺少可选的 `models.json` 时继续使用其余模型来源。不可用或无效目录数据以可见警告和有效的剩余选项呈现，排除敏感配置 | `Unit` `configuration.bun.test.ts`（`[PI-006]`） | `tested` |
| PI-007 | Run 或 completion 已获得配置 revision | 更新设置后开始原有或新操作 | 已准入操作保持原 revision 的模型、thinking 与 profile；新操作按新 revision 启动 | 缺失或未知 revision 返回 `invalid` 或 `unavailable`，禁止以当前设置代替 | `Unit` `application.bun.test.ts` — `queued launches and completions keep their admitted revision while new registrations advance` | `tested` |
| PI-008 | 设置已保存但登记暂失败 | 刷新设置 | 重试已保存的同一 revision，再向 kernel 发布 | 首次登记失败返回 `unavailable`；重试继续使用原登记内容 | `Unit` `application.bun.test.ts` — `failed configuration registration retries its archived revision before advertising it` | `tested` |
| PI-009 | kernel 已准入操作及回调身份 | `start` 并发重试原 operationId | 首次启动一次，重复请求使用同一 operationId | 同 ID 不同请求返回 `conflict`；缺失回调拒绝；同步启动失败的效果未知 | `Unit` `operations.bun.test.ts` — `concurrent retries launch once; identity, native handle and durable release are enforced`、`missing callbacks fail before claiming or launching; synchronous launch failures remain unknown` | `tested` |
| PI-010 | Run 仍在运行 | `inject` 或 `native`，查询 `status` | 向既有会话提交控制，原生请求返回完整结构化响应，状态仍可查询 | 超大原生回复明确失败，不启动第二进程；终态不重新启动 | `Unit` `operations.bun.test.ts` — `concurrent retries launch once; identity, native handle and durable release are enforced`；`application.bun.test.ts` — `a valid native request whose full reply exceeds the shared envelope fails explicitly without a second process` | `tested` |
| PI-011 | 正在等待 Run 终态 | `abort`、`release` 或模块停止 | 取消返回 `requested:true`；实际结束后才能查询终态及释放，停止等待持久化结果 | 取消回执不能证明已停止；未结束的 `release` 返回 `conflict` | `Unit` `operations.bun.test.ts` — `concurrent retries launch once; identity, native handle and durable release are enforced`、`shutdown waits for process stop evidence and durable outcome` | `tested` |
| PI-012 | 进程已结算，回调暂不可达 | 重启模块，重复 `status` / `start` | 原 `outcome` 仍可读，结算通知使用原回调身份；终态不重放 | 丢失通知不擦除已持久化终态 | `Unit` `operations.bun.test.ts` — `settled notification follows durable journal commit and keeps the original callback binding` | `tested` |
| PI-013 | 重启时操作未结算 | 查询原操作并尝试重新启动 | 未知保持 `outcome:null, failure:true` 并占用容量；取得可信停止证据后可结算为 `failed` | 原操作重试返回 `unknown`，容量满返回 `capacity`，确认停止后原请求仍不得重新执行 | `Unit` `operations.bun.test.ts` — `restart preserves unknown launch capacity and refuses replay without trusted stop evidence`、`trusted old-host descendant receipt permits failed settlement, never replay`（后者 Linux 条件用例） | `tested` |
| PI-014 | 已准入 completion 及输出限制 | `complete`、`status`、`release` | 以 commandKey 返回 operationId；成功后 `status` 携带完整 text 和 token 计数（未知为 null），重启后仍可读 | 同 key 不同输入冲突；失败、超限或无效回复不发布部分结果、不自动重放 | `Unit` `completions.bun.test.ts` — `completion returns a durable receipt; status, release and restart preserve the result without another launch`、`a closed completion with an invalid reply cannot persist partial text`、`closed completion exceeding its ${failure} bound records failure without replay` | `tested` |
| PI-015 | completion 尚未完成或发生明确失败 | `abort` 或到达超时，再查询 `status` | 确认停止后为 `failed` 或 `timed_out`，可释放且保持原终态 | 停止未知时 `failure:true`、`outcome:null`，继续占用容量，拒绝释放和重复执行 | `Unit` `completions.bun.test.ts` — `pending completion is controllable through the shared journal and abort acknowledgement cannot release it`、`a confirmed completion $code persists its $outcome outcome without a result`、`unverified stop stays unknown, consumes capacity and refuses release or replay across restart` | `tested` |
| PI-016 | 有已准入的 Run、交互请求或工具调用 | 接收 raw、question、interrupt、启动 hook、已选择工具调用 | 回调传递原 Run 身份；交互返回类型化答复，工具调用保持已准入的范围 | 未绑定工具请求被拒绝；取消或过期交互不可继续产生有效批准 | `Unit` `application.bun.test.ts` — `questions, interrupts, start hooks and delegated tools stay bound to their admitted Run`、`launch snapshots model/thinking/profile; callbacks bind raw and questions to the supplied identity`；`Integration` `integration/agent-respond-admission.bun.test.ts` — `expired actual Pi question rejects before admission without consuming its key` | `tested` |
| PI-017 | 交互响应已准入但调用方丢失回复 | 按原请求重试 | 已接受的响应返回原回执，进程收到答复一次 | 交互投递失败且未确认时保持 `unknown`，不得自行重复答复 | `Integration` `integration/agent-respond-admission.bun.test.ts` — `lost accepted response replays after expiry without answering the fake process twice`、`answer delivery failure preserves an unsettled receipt and never replays the side effect` | `tested` |
| PI-018 | 会话历史超过单次回复边界 | `transcript` 读取尾部及使用分页游标 | 实时尾部按 Run 和调用 ID 提供有界参数预览（含 codemode 代码结构）、字符数和执行阶段，生成中断不投影成已执行。尾部明确提示缺口，分页按序返回完整 UTF-8 项。分页及尾部保留相同的模型输出 `messageId`。SDK 仍可响应 status 和控制 | 超大历史不会导致模块失联。不完整记录不作为完整历史返回 | `Integration` `transcript-sdk.bun.test.ts` 与 `integration/agent-module-calls.bun.test.ts` — `[PI-018]` | `tested` |
| PI-019 | 有当前 Provider revision | `inspect` v1 查询 `environment`、`directories`、`file`、`preview` | 返回执行环境、目录或文件信息、预览引用 | 不支持的查询或 scope 返回 `invalid`；文件不可用时返回明确失败 | `API` `runtime.bun.test.ts`（`[PI-019]`，环境、目录、文件、预览消费与 revision 变化） | `tested` |
| PI-020 | 浏览器资源可用 | 调用 `browser_screenshot` | 保存指定视口 PNG，返回路径与图像内容 | 未配置浏览器时工具不存在；不允许的目标返回拒绝 | `Unit` `browser-tools.bun.test.ts` — `without a browser the tool does not exist`、`screenshots pages on this machine at the asked viewport, returns the image and keeps the file; other hosts are refused` | `tested` |
| PI-021 | 健康探测或模型目录查询遇到异常 | 查询 `health` / `inspect` | 公开结构化不可用状态及固定错误，运行日志包含相应失败事件和原因 | 隐藏私有后端细节，未知操作使用 `unknown` | `API` `runtime.bun.test.ts`（`[PI-021]`，健康与模型目录失败、结构化日志和未知操作） | `tested` |
| PI-022 | 已准入 Provider 或正在运行的会话 | `inspect` v1 查询 `models` 或 `context` | 从 Provider scope 返回模型页及 effort 选项，从 run scope 返回当前窗口用量 | 已至模型页末尾时 `nextCursor:null` | `Integration` `integration/agent-module-calls.bun.test.ts` — `[PI-022]` | `tested` |
| PI-023 | 模型分页期间配置变化，或 Pi 当前用量无法估计 | 继续检查模型或会话用量 | 新配置使用对应模型目录；未知 token 用量允许 null | 游标与所查询的 revision 不一致时返回 `conflict`，不可用模型目录明确失败 | `API` `runtime.bun.test.ts`（`[PI-023]`，配置 revision 隔离、目录失败和未知用量） | `tested` |
| PI-024 | 对话或 completion 占用并发容量 | 有效终态形成后准入另一个操作 | 原操作仍可查询，但终态不再占用并发容量，新操作可以开始 | 未确认终态仍占用容量；容量不足返回 `capacity` | `Unit` `operations.bun.test.ts`（`[PI-024]`，覆盖双向容量争用、停止未确认、终态释放及历史查询） | `tested` |
| PI-025 | Pi `subagent` 工具通过 `pi-subagents` 发起前台单代理或工作流 | 运行期间及结果落盘后读取 `transcript` | 使用既有 tool/result 项发布 Pi 投影。独立调用沿用 Pi `callId`，工作流子项以父调用和 `workflowChildren.childId` 生成稳定子 `callId`，共享父 `batchId`。RPC 部分结果中的进度及 JSONL 工具结果中的终态和工具摘要经脱敏与共享契约裁剪 | 工作流进行中的 metadata 只提供状态与活动计数，缺少步骤时保留可用摘要。Pi 抛错丢弃工作流详情时，历史保留普通错误结果。结构化后台回执立即投影为运行中，完成通知按运行标识更新原卡片，重读会话可恢复状态与结果摘要。异步工作流使用一张工作流卡。摘要优先使用结构化输出，兜底文本省略 Pi 生成的包络说明。管理调用及未知格式保持普通工具项，分页空间不足时保留原始项和游标 | `Unit` / `API` `subagent-transcript.bun.test.ts`、`Integration` `transcript-sdk.bun.test.ts`（`[PI-025]`） | `tested` |
| PI-026 | kernel 已启动本地 Pi Run | 以 operationId 调用 `inspect` 的 `commands` v1 | 按 CHAT-080 返回当前运行的缓存命令，登记 scope 为 `run` | 缺少 operationId、额外入参、未知或已结束的操作不可读，不启动探测进程 | `Integration` `application.bun.test.ts`（`[CHAT-080]`） | `tested` |
| PI-028 | 本地 Pi 活动操作 | 按名称检查 template v1 | 只读取指定操作可预览的模板 | 其他操作或缺失模板拒绝 | Integration application.bun.test.ts CHAT-088 | tested |
| PI-027 | 已选择本地 Pi 项目 | 以 provider scope 检查 workspace v1；Chat 调用 `worktree` | 返回有界的目录或 Git 审查；创建工具直接返回 `{path,base}` | 仅 `caller.kind=module` 且 `caller.module=chat` 可创建 | `Integration` `application.bun.test.ts`（`[CHAT-086]` / `[CHAT-087]`） | `tested` |

## 3. 模块级不变量与状态转换

- Start/complete 的已准入配置与操作身份持久保持（PI-007、PI-009、PI-012、PI-014）。
- 运行中 `outcome:null, failure:false`，未知 `outcome:null, failure:true`，终态 `finished`、`failed`、`timed_out` 或 `unavailable`。macOS 的活动会话需由原生 guardian 确认进程组停止后才能结算，后续轮次使用磁盘会话。取消请求及回执本身不足以释放容量；终态在重试和重启后保持原结果（PI-011 至 PI-015）。
- 所有外部效果未知时保持原身份及回执，不自行重放（PI-013、PI-015、PI-017）。
- **关联全局不变量**：[系统不变量](../../Chrona/docs/specs/invariants.md)中的 `INV-001`、`INV-003`、`INV-010`、`INV-011`、`INV-012`。

## 4. UI 与交互预期

本模块不登记独立页面。声明式 Settings 交由 Web 渲染；下表记录消费页面需满足的表现，浏览器验证仍待补（`planned`）。

### 4.1 必需状态覆盖

| 状态 | 预期可见表现 | 主要操作 / 下一步 | 验证用例 |
| :--- | :--- | :--- | :--- |
| **空态 (Empty)** | 显示继承的配置目录及模型提示、可填写覆盖字段 | 设置默认模型或沿用继承 | `Browser` / `Manual` 待补 |
| **加载态 (Loading)** | 配置及模型选项加载有反馈 | 等待读取完成 | `Browser` / `Manual` 待补 |
| **错误态 (Error)** | 显示不可用、保存或发现模型失败原因 | 修正设置或重试读取 | `Browser` / `Manual` 待补 |
| **等待态 (Waiting)** | 保存及 Provider 登记处理中，避免重复提交 | 等待保存结果 | `Browser` / `Manual` 待补 |
| **完成态 (Done)** | 表单显示已保存值及当前警告 | 继续会话或再次编辑 | `Browser` / `Manual` 待补 |

### 4.2 布局与文案检查

- [ ] 配置沿用现有中文标签，错误及继承来源可辨认。
- [ ] `1440×900`、`1024×768`、`390×844` 下保存操作可见、控件对齐，手机无横向滚动。本次未进行浏览器验证。

## 5. 变更记录（仅记录行为级变更）

| 日期 | 涉及 ID | 变更说明 |
| :--- | :--- | :--- |
| 2026-12-05 | PI-001 至 PI-024 | 初版建立，记录当前实现、明确测试映射及待补验证 |
| 2026-12-07 | PI-025 | 在 transcript 端点发布前台 Pi 子代理的有界投影 |
