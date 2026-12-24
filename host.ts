import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { PiProviderOptions } from "@chrona-org/provider-kit/drivers/pi/adapter/index";

export function piOptions(data: string, params: Record<string, unknown>): PiProviderOptions {
  const command = String(params.command || "").trim();
  if (command && !isAbsolute(command)) throw new Error("Expected an absolute Pi command path");
  return {
    command: command || Bun.which("pi") || "",
    expectedVersion: params.expectedVersion ? String(params.expectedVersion) : undefined,
    resourcesFile: params.resourcesFile ? String(params.resourcesFile) : undefined,
    chronaExtension: fileURLToPath(new URL("./adapter/resources/chrona-tools.mjs", import.meta.url)),
    browserExtension: fileURLToPath(new URL("./adapter/resources/browser-tools.mjs", import.meta.url)),
    workspaceRoot: String(params.workspaceRoot || resolve(data, "workspaces")),
    processHelper: process.env.CHRONA_PROCESS_HELPER,
    executionMode: "trusted-local",
  };
}
