import { defineModule } from "chrona";
import { z } from "zod";

const transcriptItems = z.array(z.union([
  z.strictObject({
    id: z.string().optional(),
    messageId: z.string().optional(),
    at: z.string(),
    kind: z.literal("text"),
    text: z.string(),
    thinking: z.literal(true).optional(),
    partial: z.literal(true).optional(),
  }),
  z.strictObject({ id: z.string().optional(), at: z.string(), kind: z.literal("user"), inputDigest: z.string() }),
  z.strictObject({
    id: z.string().optional(),
    messageId: z.string().optional(),
    at: z.string(),
    kind: z.literal("tool"),
    callId: z.string().optional(),
    tool: z.string(),
    args: z.string(),
    partial: z.literal(true).optional(),
    argumentChars: z.int().optional(),
    toolPhase: z.enum(["generating", "ready", "executing", "interrupted"]).optional(),
    output: z.string().optional(),
    subagent: z.looseObject({ version: z.literal(1) }).optional(),
  }),
  z.strictObject({
    id: z.string().optional(),
    at: z.string(),
    kind: z.literal("result"),
    callId: z.string().optional(),
    tool: z.string(),
    text: z.string(),
    error: z.boolean(),
    batchDetails: z.strictObject({
      items: z.array(z.strictObject({
          index: z.int(),
          toolName: z.enum(["read", "grep", "find", "ls", "bash"]),
          isError: z.boolean(),
          resultText: z.string(),
          truncated: z.boolean(),
        })),
      total: z.int(),
      succeeded: z.int(),
      failed: z.int(),
    }).optional(),
    subagent: z.looseObject({ version: z.literal(1) }).optional(),
  }),
]));

export default defineModule({
  name: "pi",
  version: "0.1.0",
  description: "Pi 执行提供方：管理进程、会话、原生协议和当前用户的配置资源。可选预装应用。",

  provides: { provider: "1.0.0" },

  dependencies: { "kernel.agent": { version: "^1.2.0" } },

  runtime: { keepAlive: true, register: true },

  permissions: {
    effects: ["network"],
    uses: [
      "agent.register",
      "runtime-callback.event",
      "runtime-callback.before-agent-start",
      "tool-delegation.invoke",
    ],
  },

  data: { schema: 1, storage: { provider: { kind: "tree", area: "data" } } },

  settings: {
    command: { title: "Pi 可执行文件的绝对路径，留空时使用 PATH", schema: z.string().default(""), apply: "restart" },
    expectedVersion: { title: "受限委托所需的 Pi 版本", schema: z.string().default(""), apply: "restart" },
    workspaceRoot: { title: "工作区根目录", schema: z.string().default(""), apply: "restart" },
    resourcesFile: { title: "Pi 资源文件路径", schema: z.string().default(""), apply: "restart" },
    profile: { title: "Pi 配置目录", schema: z.string().default(""), apply: "reload" },
    model: { title: "默认模型", schema: z.string().default(""), apply: "reload" },
    thinking: {
      title: "思考强度，留空时沿用 Pi 的默认设置",
      schema: z.enum(["", "off", "minimal", "low", "medium", "high", "xhigh", "max"]).default(""),
      apply: "reload",
    },
  },

  tools: {
    health: {
      contract: "provider",
      description: "Pi health: kernel-bound provider endpoint",
      visibility: ["kernel"],
    },
    start: {
      contract: "provider",
      description: "Pi start: kernel-bound provider endpoint",
      visibility: ["kernel"],
    },
    status: {
      contract: "provider",
      description: "Pi status: kernel-bound provider endpoint",
      visibility: ["kernel"],
      output: z.strictObject({
        operationId: z.string(),
        outcome: z.union([
          z.strictObject({
            outcome: z.enum(["finished", "failed", "timed_out", "unavailable"]),
            sessionId: z.string().nullable(),
            error: z.string().nullable(),
            stopEvidence: z.enum(["provider_idle", "turn_cancelled"]).optional(),
          }),
          z.null(),
        ]),
        failure: z.boolean(),
        completion: z.strictObject({
          text: z.string(),
          inputTokens: z.union([z.int(), z.null()]),
          outputTokens: z.union([z.int(), z.null()]),
        }).optional(),
      }),
    },
    inject: {
      contract: "provider",
      description: "Pi inject: kernel-bound provider endpoint",
      visibility: ["kernel"],
    },
    abort: {
      contract: "provider",
      description: "Pi abort: kernel-bound provider endpoint",
      visibility: ["kernel"],
    },
    release: {
      contract: "provider",
      description: "Pi release: kernel-bound provider endpoint",
      visibility: ["kernel"],
    },
    transcript: {
      contract: "provider",
      description: "Pi transcript: kernel-bound provider endpoint",
      visibility: ["kernel"],
      readOnly: true,
      input: z.strictObject({
        sessionDir: z.string(),
        limit: z.number(),
        runId: z.string().optional(),
        page: z.boolean().optional(),
        cursor: z.string().optional(),
      }),
      output: z.union([
        transcriptItems,
        z.strictObject({
          items: transcriptItems,
          nextCursor: z.union([z.string(), z.null()]),
          gaps: z.array(z.strictObject({
              file: z.string(),
              offset: z.int(),
              bytes: z.int(),
              reason: z.enum(["record_too_large", "item_too_large", "malformed_record"]),
              item: z.int().optional(),
            })),
        }),
      ]),
    },
    inspect: {
      contract: "provider",
      description: "Pi inspect: kernel-bound provider endpoint",
      visibility: ["kernel"],
      readOnly: true,
    },
    worktree: {
      contract: "provider",
      description: "创建已确认 HEAD 的独立工作树，仅限 Chat",
      visibility: ["modules"],
      idempotent: true,
      agent: "never",
      input: z.strictObject({ providerId: z.string(), path: z.string(), base: z.string(), requestKey: z.string() }),
      output: z.strictObject({ path: z.string(), base: z.string() }),
    },
    native: {
      contract: "provider",
      description: "Pi native: kernel-bound provider endpoint",
      visibility: ["kernel"],
      input: z.strictObject({ operationId: z.string(), request: z.looseObject({}) }),
      output: z.strictObject({ response: z.looseObject({}) }),
    },
    complete: {
      contract: "provider",
      description: "Pi complete: kernel-bound provider endpoint",
      visibility: ["kernel"],
      input: z.strictObject({
        commandKey: z.string(),
        configurationRevision: z.string().optional(),
        model: z.string().optional(),
        thinking: z.enum(["off", "minimal", "low", "medium", "high", "xhigh", "max"]).optional(),
        system: z.string().optional(),
        prompt: z.string(),
        maxOutputTokens: z.number(),
        timeoutMs: z.number().optional(),
      }),
      output: z.strictObject({ operationId: z.string() }),
    },
    settings: {
      agent: "explicit",
      description: "读取或校验 Pi 声明式设置",
      readOnly: true,
      input: z.strictObject({ action: z.enum(["read", "validate"]).optional(), values: z.looseObject({}).optional() }),
      output: z.strictObject({
        version: z.literal(1),
        sections: z.array(z.looseObject({ id: z.string(), title: z.string() })),
        values: z.looseObject({}),
        banners: z.array(z.strictObject({ tone: z.string(), text: z.string() })),
      }),
    },
    configure: {
      agent: "explicit",
      description: "读取当前生效的 Pi 配置及来源",
      readOnly: true,
      input: z.strictObject({ view: z.boolean().optional() }),
      output: z.strictObject({
        config: z.strictObject({
          profile: z.string().optional(),
          model: z.string().optional(),
          thinking: z.enum(["off", "minimal", "low", "medium", "high", "xhigh", "max"]).optional(),
        }),
        revision: z.string(),
        effective: z.strictObject({
          profile: z.string(),
          profileSource: z.enum(["configuration", "host.agentDir", "env.PI_CODING_AGENT_DIR", "default.HOME/.pi/agent"]),
          profileStatus: z.enum(["available", "unavailable"]),
          model: z.string().nullable(),
          modelSource: z.enum(["configuration", "host", "profile", "pi-default"]),
          thinking: z.union([z.enum(["off", "minimal", "low", "medium", "high", "xhigh", "max"]), z.null()]),
          thinkingSource: z.enum(["configuration", "host", "profile", "pi-default"]),
          warnings: z.array(z.string()),
        }),
        form: z.strictObject({
          profile: z.string(),
          model: z.string(),
          thinking: z.enum(["", "off", "minimal", "low", "medium", "high", "xhigh", "max"]),
        }),
      }),
    },
    models: {
      description: "从所选本地 Pi 配置发现模型选项，不调用模型",
      input: z.strictObject({}),
      output: z.strictObject({
        profile: z.string(),
        profileSource: z.enum(["configuration", "host.agentDir", "env.PI_CODING_AGENT_DIR", "default.HOME/.pi/agent"]),
        items: z.array(z.strictObject({ id: z.string(), label: z.string(), source: z.enum(["models.json", "settings.json", "pi"]) })),
        options: z.array(z.strictObject({ value: z.string(), label: z.string() })),
        warnings: z.array(z.string()),
        limited: z.boolean(),
        executable: z.enum(["missing", "unavailable", "ready"]),
        catalog: z.enum(["live", "fallback"]),
      }),
    },
  },

  build: {
    scripts: {
      "index.ts": "runtime.ts",
      "adapter/resources/chrona-tools.mjs": "adapter/resources/chrona-tools.ts",
      "adapter/resources/browser-tools.mjs": "adapter/resources/browser-tools.ts",
    },
    assets: [
      "LICENSE",
      "THIRD-PARTY-NOTICES.txt",
    ],
    tests: ["test.ts"],
  },

  metadata: {
    schema: 1,
    title: "Pi",
    titleZh: "Pi",
    description: "通过本机 Pi 可执行文件运行对话和 Agent 任务。",
    descriptionEn: "Run conversations and agent work through a local Pi executable.",
    category: "Providers",
    categoryZh: "执行提供方",
    icon: "cpu"
  },
});
