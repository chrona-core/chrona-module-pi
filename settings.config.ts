export const settingsConfig = {
  command: { type: "string", scope: "module", default: "", apply: "restart", description: "Pi 可执行文件的绝对路径，留空时使用 PATH" },
  expectedVersion: { type: "string", scope: "module", default: "", apply: "restart", description: "受限委托所需的 Pi 版本" },
  workspaceRoot: { type: "string", scope: "module", default: "", apply: "restart", description: "工作区根目录" },
  resourcesFile: { type: "string", scope: "module", default: "", apply: "restart", description: "Pi 资源文件路径" },
  profile: { type: "string", scope: "module", default: "", apply: "reload", description: "Pi 配置目录" },
  model: { type: "string", scope: "module", default: "", apply: "reload", description: "默认模型" },
  thinking: { type: "string", scope: "module", default: "", apply: "reload", description: "思考强度，留空时沿用 Pi 的默认设置",
    choices: ["", "off", "minimal", "low", "medium", "high", "xhigh", "max"] },
} as const;
