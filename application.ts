import { randomUUID } from "node:crypto";
import { hostname, homedir, platform } from "node:os";
import { join } from "node:path";
import { createWorktreeTool, inspectWorkspace, requireChatWorktreeCaller, workspaceArgs } from "@chrona-org/provider-kit/transport/workspace";
import { createDirectoryBrowser } from "@chrona-org/provider-kit/transport/directories";
import { fileReadArgs, readBoundedFile } from "@chrona-org/provider-kit/transport/files";
import { piSessionCommands } from '@chrona-org/provider-kit/drivers/pi/adapter/pi-provider';
import { createPreviewBridge, readPreview } from "@chrona-org/provider-kit/transport/preview-bridge";
import { directoryArgs } from "@chrona-org/provider-kit/transport/remote-protocol";
import { ProviderError } from "@chrona-org/provider-kit/shell/operations";
import { z } from "zod";
import { agentHookContribution, providerContextV1, providerInspectInput, providerAnswerSchema, runtimeStartSchema, runtimeEventSchema, type RuntimeEvent, type ProviderRunInput, type ProviderAdapter } from "@chrona-org/provider-kit/contracts";
import { piModelCatalogPage, readPiModelCatalog, readPiTranscript, piTranscriptPage, PI_TRANSCRIPT_MAX_BYTES, piCompletionUnavailable, piLaunchConfig, type PiProviderOptions } from "@chrona-org/provider-kit/drivers/pi/adapter/index";
import { Buffer } from "node:buffer";
import { createConfiguration, launchConfiguration, THINKING_LEVELS, type ConfigurationSnapshot, type ThinkingLevel } from "./configuration";
import { createPiOperations, PiError } from "./operations";
import type { PrepareCompletion } from "./completions";
import { toolSchemas, isTool, runOptionsSchema, type ToolName } from "./schema";
import { createPiToolProgress, projectPiSubagents } from "@chrona-org/provider-kit/drivers/pi/adapter/subagent-transcript";

import { createRegistration, REGISTRATION } from "./registration";
export { REGISTRATION } from "./registration";
export type ApplicationInput = {
  data: string; options: PiProviderOptions & { thinking?: ThinkingLevel };
  createProvider(options: PiProviderOptions): ProviderAdapter;
  call(target: string, args: Record<string, unknown>): Promise<unknown>;
};
function authorize(name: ToolName, caller: { kind: string } | undefined, callId: string | undefined) {
  if (name === "settings" || name === "configure" || name === "models") {
    // The router admits owner calls and modules whose uses match the configuration tool.
    // A live call receipt is mandatory; no privileged agent-admit callback exists.
    if (!callId || !caller || !["owner", "module"].includes(caller.kind)) throw new PiError("forbidden", "Pi configuration requires an admitted owner call");
  } else if (caller?.kind !== "kernel") throw new PiError("forbidden", "Pi execution endpoints require the kernel");
}
async function completionReady(snapshot: ConfigurationSnapshot, provider: ProviderAdapter, launchError: string | null): Promise<boolean> {
  if (!provider.complete || !snapshot.effective.model) return false;
  const unavailable = launchError ?? await piCompletionUnavailable(piLaunchConfig(snapshot.options), true);
  const complete = unavailable === null;
  if (!complete) {
    console.error(JSON.stringify({ component: "pi", event: "completion_unavailable", error: String(unavailable).slice(0, 300) }));
  }
  return complete;
}
export function createPiApplication({ data, options, createProvider, call }: ApplicationInput) {
  const previews = createPreviewBridge();
  const worktree = createWorktreeTool(join(data, "worktrees.sqlite"));
  const configuration = createConfiguration(data, options);
  const registration = createRegistration(configuration, call);
  async function event(callbackId: string, value: RuntimeEvent) {
    return call("runtime-callback.event", { callbackId, event: runtimeEventSchema.parse(value) });
  }
  const liveTools = new Map<string, ReturnType<typeof createPiToolProgress>>();
  const transcriptKey = ({ sessionDir, runId }: { sessionDir: string; runId: string }) => JSON.stringify([sessionDir, runId]);
  function runInput(raw: unknown, tools: ReturnType<typeof createPiToolProgress>): ProviderRunInput {
    const { operationId: _id, configurationRevision: _revision, callbacks, deadline, ...request } = runtimeStartSchema.parse(raw);
    if (!callbacks) throw new PiError("forbidden", "Pi start requires kernel-bound callbacks");
    return { ...request, token: request.token ?? "", deadline: deadline === null ? null : new Date(deadline),
      async beforeAgentStart() {
        const result = await call("runtime-callback.before-agent-start", { callbackId: callbacks });
        return z.array(agentHookContribution).max(4).parse(result);
      },
      async callTool({ name, ...args }) {
        const tool = request.tools?.find(tool => tool.name === name);
        if (!tool) throw new PiError("forbidden", "Tool is outside the Provider Run binding");
        return call("tool-delegation.invoke", { reference: tool.reference, ...args });
      },
      events: {
        async output(value) { await event(callbacks, { kind: "output", value }); },
        async session(value) { await event(callbacks, { kind: 'session', value }); },
        async raw(value) {
          tools.receive(value);
          await event(callbacks, { kind: "raw", value: value as Extract<RuntimeEvent, { kind: "raw" }>["value"] });
        },
        async progress(value) { await event(callbacks, { kind: "progress", value }); },
        async usage(value) { await event(callbacks, { kind: "usage", value }); },
        async resources(value) { await event(callbacks, { kind: "resources", value }); },
        async question(value, signal) {
          const requestId = randomUUID();
          const abort = () => { void event(callbacks, { kind: "interrupt", requestId }).catch(() => {}); };
          signal.addEventListener("abort", abort, { once: true });
          try {
            const answer = event(callbacks, { kind: "question", requestId, value });
            if (signal.aborted) abort();
            return providerAnswerSchema.parse(await answer);
          } finally { signal.removeEventListener("abort", abort); }
        },
      },
    };
  }
  const prepareCompletion: PrepareCompletion = async request => {
    if (!request.configurationRevision) throw new PiError("invalid", "Pi completion requires an admitted configuration revision");
    const snapshot = await configuration.snapshot(request.configurationRevision), model = request.model ?? snapshot.effective.model;
    if (!model) throw new PiError("unavailable", "Pi completion requires an explicit configured model");
    const thinking = request.thinking ?? snapshot.effective.thinking ?? undefined;
    return { provider: createProvider({ ...snapshot.options, model, ...(thinking ? { thinking } : {}) } as PiProviderOptions), input: {
      model, thinking, system: request.system, prompt: request.prompt, maxOutputTokens: request.maxOutputTokens, timeoutMs: request.timeoutMs,
    }, configuration: launchConfiguration(snapshot, { model: request.model, thinking: request.thinking }) };
  };
  const operations = createPiOperations(data, async request => {
    if (!request.configurationRevision) throw new PiError("invalid", "Pi launch requires an admitted configuration revision");
    const snapshot = await configuration.snapshot(request.configurationRevision), overrides = runOptionsSchema.parse(request.providerOptions ?? {});
    if (overrides.chronaRestrictedDelegation && (request.resources !== "minimal" || request.sessionId !== null || !request.deadline || request.images?.length)) {
      throw new PiError("invalid", "Restricted Pi launch requires a new conversation with minimal resources and a deadline");
    }
    if (request.model && overrides.model && request.model !== overrides.model) throw new PiError("conflict", "Pi model conflicts with the kernel-pinned model");
    const { command: _sessionCommand, ...launchOverrides } = overrides;
    const selected = { ...snapshot.options, ...launchOverrides, configurationRevision: request.configurationRevision, ...(request.model ? { model: request.model } : {}) };
    const provider = createProvider(selected), tools = createPiToolProgress();
    const input = runInput({ ...request, ...(overrides.chronaRestrictedDelegation && overrides.model ? { model: overrides.model } : {}), providerOptions: {
      ...(snapshot.effective.thinking ? { thinking: snapshot.effective.thinking } : {}), ...overrides,
    } }, tools);
    return { provider: { ...provider, start(run: ProviderRunInput) {
      const handle = provider.start(run), key = transcriptKey(run);
      liveTools.set(key, tools);
      const clear = () => { if (liveTools.get(key) === tools) liveTools.delete(key); };
      void handle.done.then(clear, clear);
      return handle;
    } }, input, configuration: launchConfiguration(snapshot, overrides, request.model) };
  }, async (operationId, callbacks, outcome) => { await event(callbacks, { kind: "settled", operationId, outcome }); }, 64, prepareCompletion);

  async function inspect(name: "health" | "transcript", args: unknown) {
    if (name === "health") {
      try {
        const snapshot = await configuration.snapshot(), provider = createProvider(snapshot.options);
        const health = await provider.health();
        const complete = await completionReady(snapshot, provider, health.available ? null : health.error ?? "Pi unavailable");
        return { name: "pi", supportsRunModel: provider.supportsRunModel ?? false, complete, ...health };
      } catch (error) {
        // Callers get a fixed reason (host configuration may be private); the operator log gets the real one.
        console.error(JSON.stringify({ component: "pi", event: "health_unavailable", error: String((error as Error)?.message ?? error).slice(0, 300) }));
        return { name: "pi", supportsRunModel: true, complete: false, available: false, sandboxed: false, error: "Pi configuration or host bridge is unavailable" };
      }
    }
    const request = args as { sessionDir: string; limit: number; runId?: string; page?: true; cursor?: string };
    if (request.page) {
      const page = await piTranscriptPage(request);
      const envelopeBytes = Buffer.byteLength(JSON.stringify({ ...page, items: [] })) - 2;
      return { ...page, items: await projectPiSubagents(page.items, { ...request, envelopeBytes }) };
    }
    const items = await readPiTranscript(request);
    const live = request.runId ? liveTools.get(transcriptKey({ ...request, runId: request.runId })) : undefined;
    return projectPiSubagents(items, { ...request, live });
  }
  type Catalog = Awaited<ReturnType<typeof readPiModelCatalog>>;
  const catalogBuilds = new Map<string, Promise<Catalog>>();
  let cachedCatalog: { revision: string; catalog: Catalog; expires: number } | undefined;
  async function modelCatalog({ options, revision }: ConfigurationSnapshot) {
    if (cachedCatalog?.revision === revision && cachedCatalog.expires > Date.now()) return cachedCatalog.catalog;
    const pending = catalogBuilds.get(revision);
    if (pending) return pending;
    if (catalogBuilds.size >= 4) throw new PiError("capacity", "Too many Pi catalog probes are running");
    const build = readPiModelCatalog(options).then(catalog => {
      cachedCatalog = { revision, catalog, expires: Date.now() + 60_000 };
      return catalog;
    }).finally(() => { catalogBuilds.delete(revision); });
    catalogBuilds.set(revision, build);
    return build;
  }
  async function query({ query, version, operationId, configurationRevision, args }: z.infer<typeof providerInspectInput>) {
    if (query === "workspace" && (version === 1 || version === 2) && !operationId) {
      const { locality, hostId, ...target } = args;
      if (version === 2 && (locality !== 'local' || hostId !== 'local' || target.action !== 'list'))
        throw new PiError('conflict', 'Workspace host changed');
      const input = workspaceArgs.parse(version === 2 ? target : args);
      const snapshot = await configuration.snapshot(configurationRevision);
      try { return { query, version, data: await inspectWorkspace(await createDirectoryBrowser(snapshot.options.workspaceRoot ?? homedir()), input) }; }
      catch (error) {
        if (error instanceof ProviderError) throw new PiError(error.code, error.message);
        throw error;
      }
    }
    if (query === 'template' && version === 1 && operationId) {
      const { name } = z.strictObject({ name: z.string().min(1).max(128) }).parse(args);
      return { query, version, data: await operations.template(operationId, name) };
    }
    if (query === 'commands' && version === 2 && !operationId) {
      await configuration.snapshot(configurationRevision);
      return { query, version, data: { commands: piSessionCommands } };
    }
    if (query === "commands" && version === 1 && operationId) {
      z.strictObject({}).parse(args);
      return { query, version, data: operations.commands(operationId) };
    }
    if (query === "context" && version === 1 && operationId) {
      z.strictObject({}).parse(args);
      return { query, version, data: providerContextV1.parse(await operations.contextUsage(operationId)) };
    }
    if (query === "preview" && [1, 2, 3].includes(version) && !operationId) {
      const data = await previews.inspect(version, args, async (input, signal) => {
        const snapshot = await configuration.snapshot(configurationRevision);
        const browser = await createDirectoryBrowser(snapshot.options.workspaceRoot ?? homedir()).catch((error: unknown) => {
          if (error instanceof ProviderError && error.code === "not_found") return createDirectoryBrowser(homedir());
          throw error;
        });
        const response = await readPreview(browser, input, signal);
        if (version !== 3 || input.action !== 'stat' || !response.ok) return response;
        const entry = await response.json();
        if (entry.kind !== 'text' || entry.size > 32768) return Response.json(entry);
        const content = await readPreview(browser, { ...input, action: 'content', revision: entry.revision }, signal);
        if (!content.ok) return content;
        return Response.json({ ...entry, text: await content.text() });
      });
      return { query, version, data };
    }
    if (query === "file" && version === 1 && !operationId) {
      const snapshot = await configuration.snapshot(configurationRevision);
      try {
        const browser = await createDirectoryBrowser(snapshot.options.workspaceRoot ?? homedir());
        return { query, version, data: await readBoundedFile(browser, fileReadArgs.parse(args)) };
      } catch (error) {
        if (error instanceof ProviderError) throw new PiError(error.code, error.message);
        throw error;
      }
    }
    if ((query === "environment" || query === "directories") && version === 1 && !operationId) {
      const snapshot = await configuration.snapshot(configurationRevision);
      try {
        const browser = await createDirectoryBrowser(snapshot.options.workspaceRoot ?? homedir()).catch((error: unknown) => {
          if (error instanceof ProviderError && error.code === "not_found") return createDirectoryBrowser(homedir());
          throw error;
        });
        if (query === "directories") {
          const { path, includeHidden } = directoryArgs.parse(args);
          return { query, version, data: await browser.list(path, includeHidden) };
        }
        z.strictObject({}).parse(args);
        return { query, version, data: { locality: "local", hostId: "local", hostName: hostname(), driver: "pi",
          driverLabel: "Pi", platform: platform(), homeDir: browser.homeDir, defaultCwd: browser.defaultCwd, directoryPolicy: browser.policy } };
      } catch (error) {
        if (error instanceof ProviderError) throw new PiError(error.code, error.message);
        throw error;
      }
    }
    if (query === "models" && version === 1 && !operationId) {
      const { cursor } = z.strictObject({ cursor: z.string().min(1).max(600).optional() }).parse(args);
      const snapshot = await configuration.snapshot(configurationRevision);
      const prefix = `${snapshot.revision}:`;
      if (cursor && !cursor.startsWith(prefix)) throw new PiError("conflict", "Pi model catalog configuration changed");
      try {
        const data = piModelCatalogPage(await modelCatalog(snapshot), cursor?.slice(prefix.length));
        return { query, version, data: { ...data, nextCursor: data.nextCursor ? prefix + data.nextCursor : null } };
      }
      catch (error) {
        if (error instanceof PiError) throw error;
        console.error(JSON.stringify({ component: "pi", event: "model_inspection_failed", error: String(error) }));
        throw new PiError("unavailable", "Pi model catalog is unavailable");
      }
    }
    throw new PiError("invalid", "Pi does not support this inspection query, version or scope");
  }
  async function handle(name: string, raw: unknown, caller?: { kind: string; module?: string }, callId?: string) {
    if (!isTool(name)) throw new PiError("not_found", "Pi tool not found");
    if (name === "worktree") {
      try {
        requireChatWorktreeCaller(caller);
        const input = toolSchemas.worktree[0].parse(raw);
        if (input.providerId !== REGISTRATION.id) throw new PiError("not_found", "Local Pi provider not found");
        const snapshot = await configuration.snapshot();
        return toolSchemas.worktree[1].parse(await worktree(await createDirectoryBrowser(snapshot.options.workspaceRoot ?? homedir()), input));
      } catch (error) {
        if (error instanceof ProviderError) throw new PiError(error.code, error.message);
        throw error;
      }
    }
    authorize(name, caller, callId);
    const args = toolSchemas[name][0].parse(raw);
    let result: unknown;
    if (name === "settings") {
      const configured = await configuration.view();
      if ("action" in args && args.action === "validate" && "values" in args) await configuration.validate({ ...configured.form, ...args.values });
      const models = await configuration.models();
      result = { version: 1, banners: [{ tone: "info", text: `配置目录来源 ${configured.effective.profileSource} · Pi CLI ${models.executable}` }, ...[...new Set([...configured.effective.warnings, ...models.warnings])].map(text => ({ tone: "warning", text }))],
        sections: [{ id: "pi", title: "Pi 本地配置", fields: [
          { key: "profile", kind: "string", label: "配置目录", monospace: true, placeholder: configured.effective.profile },
          { key: "model", kind: "select", label: "默认模型", allowCustom: true, options: models.options, placeholder: configured.effective.model ?? undefined },
          { key: "thinking", kind: "select", label: "思考强度", options: THINKING_LEVELS.map(value => ({ value, label: value })) },
        ] }], values: configured.form };
    } else if (name === "configure") result = await configuration.view();
    else if (name === "models") result = await configuration.models();
    else if (name === "inspect") result = await query(args as z.infer<typeof providerInspectInput>);
    else if (name === "start") result = await operations.start(args);
    else if (name === "complete") result = await operations.complete(args);
    else if (["status", "inject", "abort", "release", "native"].includes(name)) result = await operations.control(name, args as { operationId: string });
    else result = await inspect(name as "health" | "transcript", args);
    const parsed = toolSchemas[name][1].parse(result);
    // Enforce the bound before the SDK frames a reply, including adapter results.
    if (name === "transcript" && Buffer.byteLength(JSON.stringify(parsed)) > PI_TRANSCRIPT_MAX_BYTES) throw Object.assign(new Error("Pi transcript exceeds its reply bound"), { code: "too_large" });
    return parsed;
  }
  async function activate(values?: Record<string, unknown>) { await registration.activate(values); return {}; }
  async function refreshSettings() { await registration.refresh(); }
  async function stop() { previews.stop(); await operations.stop(); }
  return { handle, activate, refreshSettings, stop };
}

/** Never return parser values, backend exception strings, credentials or private request bodies. */
export function publicError(error: unknown): { code: string; message: string } {
  if (error instanceof PiError) return { code: error.code, message: error.message };
  if (error instanceof z.ZodError) return { code: "invalid", message: "Invalid Pi arguments" };
  if (error instanceof Error && "code" in error) {
    // Adapter errors carry fixed categories. Preserve the category without leaking
    // arbitrary backend exception text or a rejected native request body.
    const messages = {
      invalid: "Invalid Pi settings or native request",
      unsupported: "Pi native request cannot replace the bound session, model or bridge, or bypass Run admission",
      too_large: "Pi response exceeds its bound; transcript callers can request page:true and follow nextCursor",
      cursor_expired: "Pi transcript cursor expired; start a new page request",
      unavailable: "Pi backend or native handle is unavailable",
    };
    if (typeof error.code === "string" && Object.hasOwn(messages, error.code)) return { code: error.code, message: messages[error.code as keyof typeof messages] };
  }
  return { code: "unknown", message: "Pi operation remains unconfirmed" };
}
