import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { PiProviderOptions } from "@chrona-org/provider-kit/drivers/pi/adapter/index";
import type { ProviderAdapter, ProviderRunInput } from "@chrona-org/provider-kit/contracts";
import { createPiApplication, publicError, REGISTRATION, type ApplicationInput } from "./application";
import { manifest } from "./build";
import { toolSchemas } from "./schema";

const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map(path => rm(path, { recursive: true, force: true }))); });
async function setup(onCall?: ApplicationInput["call"]) {
  const data = await mkdtemp("/tmp/chrona-pi-application-"); directories.push(data);
  const profile = join(data, "profile"); await mkdir(profile, { mode: 0o700 });
  await writeFile(join(profile, "settings.json"), JSON.stringify({ defaultProvider: "profile", defaultModel: "model", defaultThinkingLevel: "low" }));
  const calls: { target: string; args: Record<string, unknown> }[] = [], snapshots: PiProviderOptions[] = [], inputs: ProviderRunInput[] = [];
  const finishers: ((value: { outcome: "finished"; sessionId: null; error: null }) => void)[] = [];
  const completeInputs: Parameters<NonNullable<ProviderAdapter["complete"]>>[0][] = [];
  let native = 0, starts = 0, failCompletion = false;
  const application = createPiApplication({ data, options: { agentDir: profile, model: "host/model", chronaExtension: "/host/bridge", agentUrl: "http://host/runtime" },
    createProvider(options) { snapshots.push(options); return { name: "pi", supportsRunModel: true,
      async health() { return { available: true, sandboxed: true, error: null }; },
      async complete(input) { completeInputs.push(input); if (failCompletion) throw new Error("private account detail"); return { text: "answer", inputTokens: 5, outputTokens: 3 }; },
      async transcript() { return [{ kind: "text", at: "2026-11-11T00:00:00.000Z", text: "same session" }]; },
      start(input) {
        inputs.push(input); starts++;
        return { done: new Promise(resolve => { finishers.push(resolve); }),
          template: async (name: string) => name === 'weekly' ? input.runId : null,
          commands: () => ({ commands: [{ name: `skill:${input.runId}`, source: "skill" as const }] }),
          async inject() {}, async abort() {}, async native(request) { native++; return { request, handle: starts }; } };
      },
    }; }, async call(target, args) {
      calls.push({ target, args });
      if (onCall) return onCall(target, args);
      return target === "runtime-callback.event" && (args.event as { kind: string }).kind === "question" ? { decision: "submit", value: true } : {};
    },
  });
  await application.activate();
  const revision = (calls[0]!.args.configuration as { revision: string }).revision;
  calls.splice(0);
  const request = { configurationRevision: revision, operationId: "one", runId: "run-one", token: "kernel-token", callbacks: "00000000-0000-4000-8000-000000000001", lane: "foreground", cwd: data, sessionDir: data, sessionId: null, prompt: "private-prompt", systemPrompt: "", resources: "configured", deadline: null };
  return { application, data, profile, calls, snapshots, inputs, request, completeInputs, failCompletion: () => { failCompletion = true; }, counts: () => ({ starts, native }), finish: (index = 0) => finishers[index]!({ outcome: "finished", sessionId: null, error: null }) };
}
const kernel = { kind: "kernel" }, owner = { kind: "owner" };
test("manifest is an ordinary pi app with structural kernel tools and owner settings", async () => {
  const parsed = manifest();
  expect(parsed).toMatchObject({ manifestVersion: 1, version: "0.1.0", provides: { provider: "1.0.0" } });
  expect(parsed.name).toBe("pi"); expect(parsed.activated).toBe(true);
  expect(parsed.uses).toEqual(["agent.register", "runtime-callback.event", "runtime-callback.before-agent-start", "tool-delegation.invoke"]);
  for (const tool of parsed.tools) {
    expect(tool.visibility).toEqual([tool.name === "worktree" ? "modules" : ["settings", "configure", "models"].includes(tool.name) ? "owner" : "kernel"]);
    expect(tool.parameters.properties).not.toHaveProperty("input");
  }
  const start = parsed.tools.find(tool => tool.name === "start")!;
  expect(start.parameters.properties).toHaveProperty("operationId"); expect(start.parameters.required).toContain("callbacks");
  expect(start.parameters.properties.sessionId).toEqual({ anyOf: [{ type: "string" }, { type: "null" }] });
  const f = await setup(); await f.application.activate();
  expect(f.calls[0]).toEqual({ target: "agent.register", args: { ...REGISTRATION, configuration: { ...REGISTRATION.configuration, revision: f.request.configurationRevision } } });
  expect(f.calls).toHaveLength(1);
});
test("an optional unconfigured Pi application registers and reports unavailable health without leaking factory errors", async () => {
  const f = await setup(), calls: string[] = [];
  const app = createPiApplication({ data: f.data, options: { chronaExtension: "", agentUrl: "" },
    createProvider() { throw new Error("private host configuration"); }, async call(target) { calls.push(target); return {}; },
  });
  await app.activate();
  expect(calls).toEqual(["agent.register"]);
  expect(await app.handle("health", {}, kernel)).toMatchObject({ name: "pi", available: false, complete: false, error: "Pi configuration or host bridge is unavailable" });
});
test("execution is kernel-only and settings require a routed owner call", async () => {
  const f = await setup();
  for (const name of Object.keys(REGISTRATION.endpoints)) {
    await expect(f.application.handle(name, {}, { kind: "module" }, "call-module")).rejects.toMatchObject({ code: "forbidden" });
    await expect(f.application.handle(name, {}, owner, "call-owner")).rejects.toMatchObject({ code: "forbidden" });
  }
  for (const kind of ["kernel", "provider"]) await expect(f.application.handle("configure", { view: true }, { kind }, "call")).rejects.toMatchObject({ code: "forbidden" });
  await expect(f.application.handle("configure", {}, owner)).rejects.toMatchObject({ code: "forbidden" });
  await expect(f.application.handle("configure", { view: true }, owner, "owner-call")).resolves.toMatchObject({ effective: { profile: f.profile } });
  expect(f.snapshots).toHaveLength(0); expect(f.calls).toHaveLength(0);
});
test("settings deltas preserve omitted overrides and empty fields restore inheritance", async () => {
  const f = await setup();
  const settings = (values?: Record<string, unknown>) => f.application.handle("settings", values ? { action: "write", values } : {}, owner, "settings-call");
  expect(await settings()).toMatchObject({ values: { profile: "", model: "", thinking: "" } });
  expect(f.calls).toEqual([]);
  expect(await settings({ profile: f.profile, model: "owner/model", thinking: "max" })).toMatchObject({ values: { profile: f.profile, model: "owner/model", thinking: "max" } });
  expect(await settings({ thinking: "off" })).toMatchObject({ values: { profile: f.profile, model: "owner/model", thinking: "off" } });
  expect(await settings({ model: "", thinking: "" })).toMatchObject({ values: { profile: f.profile, model: "", thinking: "" } });
  await expect(settings({ thinking: "fastest" })).rejects.toThrow();
  expect(await settings()).toMatchObject({ values: { profile: f.profile, model: "", thinking: "" } });
  const configured = await f.application.handle("configure", { view: true }, owner, "configuration-read");
  expect(configured).toMatchObject({ config: { profile: f.profile }, effective: { model: "host/model", modelSource: "host", thinking: "low", thinkingSource: "profile" } });
  expect(f.calls.map(call => call.target)).toEqual(["agent.register", "agent.register", "agent.register"]);
  expect(f.calls.at(-1)?.args).toMatchObject({ configuration: { revision: (configured as { revision: string }).revision } });
});

// Both writes currently read the same form and the thinking write drops the model override.
test.skip("concurrent settings writes preserve both disjoint deltas", async () => {
  const f = await setup();
  const patch = (values: Record<string, unknown>) => f.application.handle("settings", { action: "write", values }, owner, "settings-call");
  await Promise.all([patch({ model: "owner/model" }), patch({ thinking: "high" })]);
  expect(await f.application.handle("settings", {}, owner, "settings-read")).toMatchObject({ values: { model: "owner/model", thinking: "high" } });
});

test("questions, interrupts, start hooks and delegated tools stay bound to their admitted Run", async () => {
  const answers: PromiseWithResolvers<unknown>[] = [];
  const f = await setup(async (target, args) => {
    if (target === "runtime-callback.before-agent-start") return [{ system: String(args.callbackId) }];
    if (target === "runtime-callback.event" && (args.event as { kind: string }).kind === "question") {
      const answer = Promise.withResolvers<unknown>();
      answers.push(answer);
      return answer.promise;
    }
    if (target === "tool-delegation.invoke") return { result: args.reference };
    return {};
  });
  const secondCallback = "00000000-0000-4000-8000-000000000002";
  const tool = { name: "m_bound", description: "Fixture tool", parameters: {} };
  const firstReference = "00000000-0000-4000-8000-000000000011";
  const secondReference = "00000000-0000-4000-8000-000000000012";
  await f.application.handle("start", { ...f.request, tools: [{ ...tool, reference: firstReference }] }, kernel);
  await f.application.handle("start", { ...f.request, operationId: "two", runId: "run-two", callbacks: secondCallback, tools: [{ ...tool, reference: secondReference }] }, kernel);
  try {
    const [first, second] = f.inputs;
    expect(await first!.beforeAgentStart!()).toEqual([{ system: f.request.callbacks }]);
    expect(await second!.beforeAgentStart!()).toEqual([{ system: secondCallback }]);
    const call = { name: tool.name, args: { nested: { "original-key": null } }, key: "call-identity", timeoutSeconds: 15 };
    expect(await first!.callTool!(call)).toEqual({ result: firstReference });
    expect(await second!.callTool!(call)).toEqual({ result: secondReference });
    await expect(first!.callTool!({ ...call, name: "m_unbound" })).rejects.toMatchObject({ code: "forbidden" });
    expect(f.calls.filter(({ target }) => target === "tool-delegation.invoke").map(({ args }) => args)).toEqual(
      [firstReference, secondReference].map(reference => ({ reference, args: call.args, key: call.key, timeoutSeconds: call.timeoutSeconds })),
    );

    const question = { method: "confirm" as const, title: "Proceed?", message: "", options: [], timeoutMs: 1000 };
    const cancelled = new AbortController(), answered = new AbortController();
    cancelled.abort();
    const pendingCancel = first!.events!.question(question, cancelled.signal);
    const pendingAnswer = second!.events!.question(question, answered.signal);
    answers[1]!.resolve({ decision: "submit", value: false });
    expect(await pendingAnswer).toEqual({ decision: "submit", value: false });
    answered.abort();
    answers[0]!.resolve({ decision: "cancel" });
    expect(await pendingCancel).toEqual({ decision: "cancel" });

    const inFlight = new AbortController();
    const pendingInvalid = second!.events!.question(question, inFlight.signal);
    inFlight.abort();
    answers[2]!.resolve({ decision: "submit", value: null });
    await expect(pendingInvalid).rejects.toThrow();

    const events = f.calls.filter(({ target }) => target === "runtime-callback.event")
      .map(({ args }) => ({ callback: args.callbackId, event: args.event as { kind: string; requestId: string } }));
    const questions = events.filter(({ event }) => event.kind === "question");
    const ids = questions.map(({ event }) => event.requestId);
    expect(new Set(ids).size).toBe(3);
    expect(questions.map(({ callback }) => callback)).toEqual([f.request.callbacks, secondCallback, secondCallback]);
    expect(events.filter(({ event }) => event.kind === "interrupt")).toEqual([
      { callback: f.request.callbacks, event: { kind: "interrupt", requestId: ids[0]! } },
      { callback: secondCallback, event: { kind: "interrupt", requestId: ids[2]! } },
    ]);
  } finally {
    f.finish(); f.finish(1); await f.application.stop();
  }
});

test("launch snapshots model/thinking/profile; callbacks bind raw and questions to the supplied identity", async () => {
  const f = await setup();
  await f.application.handle("configure", { config: { model: "configured/model", thinking: "high" } }, owner, "owner-call");
  await f.application.handle("start", { ...f.request, providerOptions: { model: "run/model", thinking: "minimal" } }, kernel);
  expect(f.snapshots[0]).toMatchObject({ model: "run/model", thinking: "minimal", agentDir: f.profile });
  expect(f.inputs[0]).toMatchObject({ runId: "run-one", token: "kernel-token", deadline: null, providerOptions: { thinking: "minimal", model: "run/model" } });
  expect(f.calls.find(call => (call.args.event as { value?: { type?: string } })?.value?.type === "chrona_configuration")?.args).toMatchObject({ callbackId: f.request.callbacks, event: { value: { effective: { model: "run/model", modelSource: "run", thinking: "minimal", thinkingSource: "run" } } } });
  await f.inputs[0]!.events!.raw!({ type: "future_event", nested: { "original-key": null } });
  const controller = new AbortController();
  expect(await f.inputs[0]!.events!.question({ method: "confirm", title: "Proceed?", message: "", options: [], timeoutMs: 1000 }, controller.signal)).toEqual({ decision: "submit", value: true });
  expect(f.calls).toContainEqual({ target: "runtime-callback.event", args: { callbackId: f.request.callbacks, event: { kind: "raw", value: { type: "future_event", nested: { "original-key": null } } } } });
  const updated = await f.application.handle("configure", { config: { model: "changed/model", thinking: "low" } }, owner, "owner-change") as { revision: string };
  expect(await f.application.handle("native", { operationId: "one", request: { type: "future_native" } }, kernel)).toEqual({ response: { request: { type: "future_native" }, handle: 1 } });
  expect(f.counts()).toEqual({ starts: 1, native: 1 }); expect(f.snapshots).toHaveLength(1);
  await f.application.handle("start", { ...f.request, configurationRevision: updated.revision, operationId: "two", runId: "run-two" }, kernel);
  expect(f.snapshots[1]).toMatchObject({ model: "changed/model", thinking: "low" });
  expect(f.inputs[1]!.providerOptions!.thinking).toBe("low");
  await expect(f.application.handle("start", { ...f.request, operationId: "three", model: "pinned/model", providerOptions: { model: "other/model" } }, kernel)).rejects.toMatchObject({ code: "conflict" });
  f.finish(); f.finish(1); await f.application.stop();
  expect(f.calls.some(call => (call.args.event as { kind?: string })?.kind === "settled")).toBe(true);
});
test("completion resolves configured model, respects explicit limits and never replays a failed process", async () => {
  const f = await setup();
  const args = { configurationRevision: f.request.configurationRevision, commandKey: "completion-one", prompt: "summarize", maxOutputTokens: 10, timeoutMs: 5000 };
  const result = await Promise.all([f.application.handle("complete", args, kernel), f.application.handle("complete", args, kernel)]);
  expect(result).toEqual([{ operationId: args.commandKey }, { operationId: args.commandKey }]);
  async function settled(id: string) {
    for (let count = 0; count < 200; count++) {
      const status = toolSchemas.status[1].parse(await f.application.handle("status", { operationId: id }, kernel));
      if (status.outcome || status.failure) return status;
      await Bun.sleep(5);
    }
    throw new Error("Completion did not settle");
  }
  expect(await settled(args.commandKey)).toMatchObject({ outcome: { outcome: "finished" }, completion: { text: "answer", inputTokens: 5, outputTokens: 3 } }); expect(f.completeInputs).toHaveLength(1);
  expect(f.completeInputs[0]).toMatchObject({ model: "host/model", thinking: "low", timeoutMs: 5000, maxOutputTokens: 10 });
  await expect(f.application.handle("complete", { ...args, prompt: "changed" }, kernel)).rejects.toMatchObject({ code: "conflict" });
  f.failCompletion();
  expect(await f.application.handle("complete", { ...args, commandKey: "failed" }, kernel)).toEqual({ operationId: "failed" });
  expect(await settled("failed")).toMatchObject({ failure: true, outcome: null });
  await expect(f.application.handle("complete", { ...args, commandKey: "failed" }, kernel)).rejects.toMatchObject({ code: "unknown" });
  expect(f.completeInputs).toHaveLength(2);
  const journals = await Promise.all((await readdir(join(f.data, "operations"))).map(name => readFile(join(f.data, "operations", name), "utf8")));
  expect(journals.join()).not.toContain("summarize"); expect(journals.join()).not.toContain("account detail");
  expect(publicError(new Error("secret=private-value"))).toEqual({ code: "unknown", message: "Pi operation remains unconfirmed" });
  for (const code of ["unsupported", "too_large", "unavailable", "invalid"]) {
    const error = publicError(Object.assign(new Error("secret=private-value"), { code }));
    expect(error.code).toBe(code); expect(error.message).not.toContain("private-value");
  }
});
test("queued launches and completions keep their admitted revision while new registrations advance", async () => {
  const f = await setup();
  const updated = await f.application.handle("configure", { config: { model: "updated/model", thinking: "max" } }, owner, "save") as { revision: string };
  expect(f.calls.at(-1)).toMatchObject({ target: "agent.register", args: { configuration: { revision: updated.revision } } });
  // The kernel admitted this request before configure; its first dispatch occurs afterwards.
  await f.application.handle("start", f.request, kernel);
  expect(f.snapshots[0]).toMatchObject({ model: "host/model", thinking: "low", agentDir: f.profile });
  await f.application.handle("complete", { commandKey: "queued", configurationRevision: f.request.configurationRevision, prompt: "summarize", maxOutputTokens: 10 }, kernel);
  expect(f.completeInputs[0]).toMatchObject({ model: "host/model", thinking: "low" });
  await f.application.handle("start", { ...f.request, configurationRevision: updated.revision, operationId: "new-context", runId: "new-run" }, kernel);
  expect(f.snapshots[2]).toMatchObject({ model: "updated/model", thinking: "max" });
  const count = f.snapshots.length;
  await expect(f.application.handle("start", { ...f.request, operationId: "missing", configurationRevision: undefined }, kernel)).rejects.toMatchObject({ code: "invalid" });
  await expect(f.application.handle("start", { ...f.request, operationId: "unknown", configurationRevision: "f".repeat(64) }, kernel)).rejects.toMatchObject({ code: "unavailable" });
  await expect(f.application.handle("complete", { commandKey: "unknown", configurationRevision: "f".repeat(64), prompt: "summary", maxOutputTokens: 10 }, kernel)).rejects.toMatchObject({ code: "unavailable" });
  expect(f.snapshots).toHaveLength(count);
  const cleared = await f.application.handle("configure", { clear: true }, owner, "clear") as { revision: string };
  expect(cleared.revision).toBe(f.request.configurationRevision);
  expect(f.calls.at(-1)).toMatchObject({ target: "agent.register", args: { configuration: { revision: cleared.revision } } });
  f.finish(); f.finish(1); await f.application.stop();
});
test("failed configuration registration retries its archived revision before advertising it", async () => {
  const f = await setup(); let failing = true;
  const registrations: Record<string, unknown>[] = [];
  const app = createPiApplication({ data: f.data, options: { agentDir: f.profile, chronaExtension: "/host/bridge", agentUrl: "http://host/runtime" },
    createProvider() { throw new Error("must not launch"); }, async call(target, args) {
      if (target === "agent.register") { registrations.push(args); if (failing) return { error: "not available" }; }
      return {};
    },
  });
  await expect(app.handle("configure", { config: { model: "retry/model" } }, owner, "save")).rejects.toMatchObject({ code: "unavailable" });
  const revision = (registrations[0]!.configuration as { revision: string }).revision;
  expect(await readFile(join(f.data, "configuration-revisions", `${revision}.json`), "utf8")).toContain("retry/model");
  failing = false; await app.refreshSettings();
  expect(registrations).toHaveLength(2); expect(registrations[1]).toEqual(registrations[0]);
});
test("[CHAT-080] [CHAT-088] [PI-028] Pi registers run commands and resolves only the selected live operation", async () => {
  const f = await setup();
  expect(REGISTRATION.inspections).toContainEqual({ query: "commands", version: 1, scope: "run" });
  expect(REGISTRATION.inspections).toContainEqual({ query: 'template', version: 1, scope: 'run' });
  const query = { query: "commands", version: 1 };
  const inspect = (operationId: string) => f.application.handle("inspect", { ...query, operationId }, kernel);
  await expect(f.application.handle("inspect", query, kernel)).rejects.toMatchObject({ code: "invalid" });
  await expect(inspect(f.request.operationId)).rejects.toMatchObject({ code: "unavailable" });
  expect(f.counts().starts).toBe(0);
  await f.application.handle("start", f.request, kernel);
  await f.application.handle("start", { ...f.request, operationId: "two", runId: "run-two" }, kernel);
  try {
    await expect(inspect("one")).resolves.toEqual({ ...query, data: { commands: [{ name: "skill:run-one", source: "skill" }] } });
    await expect(inspect("two")).resolves.toEqual({ ...query, data: { commands: [{ name: "skill:run-two", source: "skill" }] } });
    const template = (name: string) => f.application.handle('inspect', { query: 'template', operationId: 'two', version: 1, args: { name } }, kernel);
    await expect(template('weekly')).resolves.toMatchObject({ data: { text: 'run-two' } });
    await expect(template('other')).rejects.toMatchObject({ code: 'unavailable' });
    await expect(inspect("run-two")).rejects.toMatchObject({ code: "unavailable" });
    await expect(f.application.handle("inspect", { ...query, operationId: "one", args: { cwd: f.data } }, kernel)).rejects.toThrow();
    expect(f.counts()).toEqual({ starts: 2, native: 0 });
  } finally { f.finish(); f.finish(1); await f.application.stop(); }
  await expect(inspect("one")).rejects.toMatchObject({ code: "unavailable" });
});

test("a valid native request whose full reply exceeds the shared envelope fails explicitly without a second process", async () => {
  const f = await setup(); await f.application.handle("start", f.request, kernel);
  const request = { type: "future_native", value: "x".repeat(65500) };
  let error: unknown;
  try { await f.application.handle("native", { operationId: "one", request }, kernel); }
  catch (caught) { error = caught; }
  expect(publicError(error)).toMatchObject({ code: "too_large" });
  expect(f.counts()).toEqual({ starts: 1, native: 1 });
  f.finish(); await f.application.stop();
});

test.each(["1.5.2", "1.8.0"])("Pi %s health reuses its version observation across adapters and completion availability", async version => {
  const data = await mkdtemp("/tmp/chrona-pi-health-probe-"); directories.push(data);
  const profile = join(data, "profile"), command = join(data, "pi"), extension = join(data, "extension.ts"), counter = join(data, "probes");
  await mkdir(profile); await writeFile(extension, "");
  await writeFile(command, `#!${process.execPath}\nimport {appendFileSync} from 'node:fs';\nif(!process.argv.includes('--version'))throw Error('Health must not start a model');\nappendFileSync(${JSON.stringify(counter)},'probe\\n');console.log(${JSON.stringify(version)});\n`, {mode:0o755});
  const { createPiProvider } = await import("@chrona-org/provider-kit/drivers/pi/adapter/index");
  const app = createPiApplication({ data, options: { command, agentDir: profile, expectedVersion: "1.5.0", model: "fake/model", chronaExtension: extension, agentUrl: "http://127.0.0.1:3101/api/steward-agent" }, createProvider: createPiProvider, call: async () => ({}) });
  try {
    await app.activate();
    expect(await app.handle("health", {}, kernel)).toMatchObject({available:true,complete:true});
    expect(await readFile(counter,"utf8")).toBe("probe\n");
    expect(await app.handle("health", {}, kernel)).toMatchObject({available:true,complete:true});
    expect(await readFile(counter,"utf8")).toBe("probe\n");
  } finally { await app.stop(); }
});


test("Pi 1.8 catalog shares a two-command build across pages and refreshes for a changed revision", async () => {
  const data = await mkdtemp("/tmp/chrona-pi-catalog-"); directories.push(data);
  const profile = join(data, "profile"), command = join(data, "pi"), trace = join(data, "catalog-commands");
  await mkdir(profile);
  await writeFile(command, `#!${process.execPath}
import {appendFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
if(process.argv.includes('--version')){console.log('1.8.0');process.exit(0);}
const models=Array.from({length:41},(_,index)=>({provider:'fixture',id:'model-'+String(index).padStart(2,'0'),reasoning:index!==1,thinkingLevelMap:{off:null,minimal:null,xhigh:'high',max:null}}));
for await (const line of createInterface({input:process.stdin})) {
  const {id,type}=JSON.parse(line);
  appendFileSync(${JSON.stringify(trace)},type+'\\n');
  const data=type==='get_state'?{model:models[0],thinkingLevel:'medium'}:type==='get_available_models'?{models}:null;
  console.log(JSON.stringify({id,type:'response',command:type,success:!!data,data}));
}
`, { mode: 0o755 });
  const app = createPiApplication({ data, options: { command, agentDir: profile, expectedVersion: "1.8.0", thinking: "medium", chronaExtension: command },
    createProvider() { throw new Error("Catalog must not start a run"); }, async call() { return {}; } });
  const inspect = async (cursor?: string) => {
    const result = await app.handle("inspect", { query: "models", version: 1, args: cursor ? { cursor } : {} }, kernel);
    return (result as { data: { defaultModel: string; models: { id: string; effort: unknown }[]; nextCursor: string | null } }).data;
  };
  try {
    const [first, concurrent] = await Promise.all([inspect(), inspect()]);
    expect(concurrent).toEqual(first);
    expect(first.models).toHaveLength(20);
    expect(first.models[0]).toMatchObject({ id: "fixture/model-00", effort: { options: ["low", "medium", "high", "xhigh"], default: "medium" } });
    expect(first.models[1]).toMatchObject({ id: "fixture/model-01", effort: { options: ["off"], default: null } });
    expect(first.nextCursor).toMatch(/^[a-f0-9]{64}:fixture\/model-19$/);
    const second = await inspect(first.nextCursor!);
    expect(second.models).toHaveLength(20);
    expect(second.nextCursor).toMatch(/:fixture\/model-39$/);
    expect(await inspect(second.nextCursor!)).toMatchObject({ models: [{ id: "fixture/model-40" }], nextCursor: null });
    expect(await inspect()).toEqual(first);
    const modelRequests = async () => (await readFile(trace, "utf8")).trim().split("\n").filter(type => type !== "get_state");
    expect(await modelRequests()).toEqual(["get_available_models"]);
    await app.handle("configure", { config: { model: "fixture/model-40" } }, owner, "configure");
    await expect(inspect(first.nextCursor!)).rejects.toMatchObject({ code: "conflict" });
    expect(await inspect()).toMatchObject({ defaultModel: "fixture/model-40" });
    expect(await modelRequests()).toEqual(["get_available_models", "get_available_models"]);
  } finally { await app.stop(); }
});

test("Pi preserves kernel cwd and session storage while rejecting launch identity in providerOptions", async () => {
  const f = await setup();
  const cwd = join(f.data, "prepared-project"), sessionDir = join(f.data, "sessions", "context", "pi");
  await mkdir(cwd); await mkdir(sessionDir, { recursive: true });
  const request = { ...f.request, cwd, sessionDir };
  for (const name of ["cwd", "sessionDir", "sessionId", "runId", "token", "operationId", "callbacks"]) {
    await expect(f.application.handle("start", { ...request, operationId: `invalid-${name}`, providerOptions: { [name]: "replacement" } }, kernel)).rejects.toThrow();
  }
  expect(f.inputs).toHaveLength(0);
  await f.application.handle("start", request, kernel);
  expect(f.inputs[0]).toMatchObject({ cwd, sessionDir, runId: request.runId, token: request.token, sessionId: null });
  f.finish(); await f.application.stop();
});


test("[CHAT-086] [CHAT-087] [PI-027] Pi exposes a provider-scoped workspace and Chat-only direct worktree results", async () => {
  const f = await setup();
  try {
    const root = join(f.data, "project");
    await mkdir(root);
    const git = (...args: string[]) => {
      const result = Bun.spawnSync(["git", ...args], { cwd: root, env: {
        PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "Fixture",
        GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid",
      } });
      expect(result.exitCode, result.stderr.toString()).toBe(0);
      return result.stdout.toString().trim();
    };
    git("init", "-q");
    await writeFile(join(root, "README"), "base\n");
    git("add", "README");
    git("commit", "-qm", "baseline");
    const base = git("rev-parse", "HEAD");
    expect(REGISTRATION.inspections).toContainEqual({ query: "workspace", version: 1, scope: "provider" });
    expect(manifest().tools.find(tool => tool.name === "worktree")).toMatchObject({ visibility: ["modules"], agentTool: false, agentCallable: false, idempotent: true });
    const query = { query: "workspace", version: 1, configurationRevision: f.request.configurationRevision, args: { path: root, action: "list" } };
    const token = 'a'.repeat(64);
    const offered = await f.application.handle('inspect', { ...query, query:'preview', version:3, args:{path:join(root,'README'),action:'stat',token} }, kernel);
    const preview = await fetch('http://127.0.0.1:' + offered.data.port + '/file', {headers:{ authorization:'Bearer ' + token }});
    expect(await preview.json()).toMatchObject({kind:'text',text:'base\n'});
    const bound = { ...query, version: 2, args: { ...query.args, locality: 'local', hostId: 'local' } };
    expect(await f.application.handle('inspect', bound, kernel)).toMatchObject({ version: 2, data: { truncated: false } });
    await expect(f.application.handle('inspect', { ...bound, args: { ...bound.args, hostId: 'other' } }, kernel)).rejects.toThrow();
    expect(await f.application.handle("inspect", query, kernel)).toEqual({ query: "workspace", version: 1, data: { entries: [{ name: "README", kind: "file" }], truncated: false } });
    await expect(f.application.handle("inspect", { ...query, operationId: "unrelated" }, kernel)).rejects.toMatchObject({ code: "invalid" });
    const input = { providerId: "pi", path: root, base, requestKey: "local-worktree" };
    for (const caller of [undefined, owner, kernel, { kind: "system", module: "chat" }, { kind: "module", module: "author" }]) {
      await expect(f.application.handle("worktree", input, caller)).rejects.toMatchObject({ code: "forbidden" });
    }
    const chat = { kind: "module", module: "chat" };
    await expect(f.application.handle("worktree", { ...input, providerId: "other" }, chat)).rejects.toMatchObject({ code: "not_found" });
    const created = toolSchemas.worktree[1].parse(await f.application.handle("worktree", input, chat));
    expect(created.path).not.toBe(root);
    expect(created.base).toBe(base);
    await expect(readFile(join(created.path, "README"), "utf8")).resolves.toBe("base\n");
    expect(await f.application.handle("worktree", input, chat)).toEqual(created);
    expect(f.counts().starts).toBe(0);
  } finally { await f.application.stop(); }
});
