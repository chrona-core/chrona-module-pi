import { agentProviderRegisterInput } from "@chrona-org/provider-kit/contracts";
import { configureInput, type createConfiguration } from "./configuration";
import { PiError } from "./operations";
import { createRegistrationManager } from "@chrona-org/provider-kit/shell/registration";
import { modernPi } from "@chrona-org/provider-kit/drivers/pi/adapter/pi-resources";

export const REGISTRATION = agentProviderRegisterInput.parse({
  id: "pi", name: "Pi", protocolVersion: 1,
  capabilities: { conversation: true, completion: true, native: true, images: true, interactions: true, resume: true, liveTranscript: true, incrementalOutput: true, restrictedDelegation: true },
  endpoints: { health: "health", start: "start", status: "status", inject: "inject", abort: "abort", release: "release", transcript: "transcript", native: "native", complete: "complete", inspect: "inspect" },
  inspections: [{ query: "models", version: 1, scope: "provider" },
    { query: "environment", version: 1, scope: "provider" }, { query: "directories", version: 1, scope: "provider" }, { query: "file", version: 1, scope: "provider" },
    { query: "preview", version: 1, scope: "provider" }, { query: "preview", version: 2, scope: "provider" },
    { query: "preview", version: 3, scope: "provider" },
    { query: "workspace", version: 1, scope: "provider" }, { query: "workspace", version: 2, scope: "provider" },
    { query: "context", version: 1, scope: "run" }, { query: "commands", version: 1, scope: "run" }, { query: "template", version: 1, scope: "run" }],
  configuration: { tool: "settings" },
});
/** Archive before advertising a revision; serialize writes and registration so newer settings cannot be overwritten by an older response. */
export function createRegistration(configuration: ReturnType<typeof createConfiguration>, call: (target: string, args: Record<string, unknown>) => Promise<unknown>) {
  const manager = createRegistrationManager(configuration.archive, async saved => {
    const capabilities = { ...REGISTRATION.capabilities };
    if (!modernPi(configuration.expectedVersion)) delete capabilities.restrictedDelegation;
    const result = await call("agent.register", { ...REGISTRATION, capabilities,
      configuration: { ...REGISTRATION.configuration!, revision: saved.revision } });
    if (result && typeof result === "object" && "error" in result) throw new PiError("unavailable", "Pi provider registration rejected");
  });
  async function configure(raw: unknown) {
    const args = configureInput.parse(raw);
    return manager.serialize(async () => {
      const result = await configuration.configure(args);
      if (args.config !== undefined || args.clear || args.form) return manager.register();
      return result;
    });
  }
  async function refresh() {
    try { await manager.refresh(); }
    catch { console.error("Pi 提供方配置登记失败，稍后重试"); }
  }
  return { activate: manager.activate, configure, refresh };
}
