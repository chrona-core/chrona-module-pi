import { strict as assert } from "node:assert";
import { mock } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ProviderRunInput } from "@chrona-org/provider-kit/contracts";
import { piTranscript, piTranscriptPage, PI_TRANSCRIPT_MAX_BYTES } from "@chrona-org/provider-kit/drivers/pi/adapter/pi-transcript";
import { piModelCatalogPage } from "@chrona-org/provider-kit/drivers/pi/adapter/pi-model-catalog";

type Trigger = { id: string; args: Record<string, unknown>; caller?: { kind: string }; call?: { id: string } };
let tool!: (value: Trigger) => Promise<{ result: unknown }>, activated!: () => Promise<unknown>, disconnect!: () => void;
const calls: { target: unknown; args: Record<string, unknown> }[] = [], configurations: Record<string, unknown>[] = [], runs: ProviderRunInput[] = [];
let finish!: (value: { outcome: "finished"; sessionId: null; error: null }) => void, starts = 0;
let failHealth = false, failCatalog = false;
const catalogs: string[] = [];
const model = (id: string) => ({ id, label: id, effort: null });
const firstPage = (selected: string) => [selected, ...Array.from({ length: 18 }, (_, index) => `page:one-${String(index).padStart(2, "0")}`), "page:two"].map(model);
const data = process.env.CHRONA_DATA!, scenario = process.argv[2]!;
class ModelError extends Error { constructor(readonly code: string, message: string) { super(message); } }
mock.module("chrona", () => ({ ModelError, chrona: { paths: { data }, dependencies: { web: "web-module-id" }, async call(target: unknown, args: Record<string, unknown>) { calls.push({ target, args }); return {}; } },
  on(name: string, callback: typeof tool & typeof activated) { if (name === "tool") tool = callback; if (name === "activated") activated = callback; }, onDisconnect(callback: () => void) { disconnect = callback; },
}));
mock.module("@chrona-org/provider-kit/drivers/pi/adapter/index", () => ({ piTranscriptPage, readPiTranscript: piTranscript, PI_TRANSCRIPT_MAX_BYTES, PI_MODEL_ENVIRONMENT_KEYS: ["OPENAI_API_KEY"],
  async inspectPiLaunch() { return null; },
  async listPiModels() { return ["fixture/available"]; },
  piModelCatalogPage,
  async readPiModelCatalog({ model: selected }: { model: string }) {
    catalogs.push(selected);
    if (failCatalog) throw new Error("synthetic internal catalog failure");
    return { defaultModel: selected, models: [...firstPage(selected), model("tail/model")] };
  },
  piLaunchConfig: (options: Record<string, unknown>) => options,
  async piCompletionUnavailable() { return null; },
  createPiSessions() {
    return {
      async close() {},
      createProvider(options: Record<string, unknown>) {
        configurations.push(options);
        return {
          name: "pi", supportsRunModel: true, async health() {
            if (failHealth) throw new Error("synthetic internal health failure");
            return { available: true, sandboxed: false, error: null };
          },
          start(input: ProviderRunInput) {
            starts++;
            runs.push(input);
            return { done: new Promise(resolve => { finish = resolve; }), async inject() {}, async abort() {},
              async contextUsage() { return { windowTokens: 100_000, usedTokens: null }; },
              async native(request: Record<string, unknown>) {
                if (request.type === "backend_failure") throw new Error("synthetic private native exception");
                return { type: "response", request, instance: starts };
              } };
          },
        };
      },
    };
  },
}));
if (scenario === "invalid") {
  await writeFile(join(data, "pi-host.json"), '{"privateHostValue":');
  await assert.rejects(import("./runtime.js"), { message: `Pi configuration could not be read: ${join(data, "pi-host.json")}` });
  assert.equal(configurations.length, 0);
} else {
  const profile = join(data, "profile"); await mkdir(profile, { mode: 0o700 });
  await writeFile(join(profile, "settings.json"), JSON.stringify({ defaultProvider: "local", defaultModel: "fixture", defaultThinkingLevel: "high" }));
  await writeFile(join(data, "pi-host.json"), JSON.stringify({ command: "/fake/pi", agentDir: profile, chronaExtension: "/host/bridge", agentUrl: "http://host/runtime", environment: { OPENAI_API_KEY: "fixture-only-credential", CHRONA_UNSAFE_CARRIER: "must-not-install" } }));
  await import("./runtime");
  assert.equal(process.env.OPENAI_API_KEY, "fixture-only-credential"); assert.equal(process.env.CHRONA_UNSAFE_CARRIER, undefined);
  await activated(); assert.equal(calls[0]!.target, "agent.register");
  for (const id of ["health", "start", "status", "inject", "abort", "release", "native", "transcript", "complete"]) await assert.rejects(tool({ id, args: {}, caller: { kind: "module" }, call: { id: "consumer-call" } }), { code: "forbidden" });
  assert.equal(configurations.length, 0);
  const models = await tool({ id: "models", args: {}, caller: { kind: "owner" }, call: { id: "owner-call" } });
  assert.deepEqual((models.result as { items: unknown[] }).items, [{ id: "fixture/available", label: "fixture/available", source: "pi" }]);
  const configurationRevision = (calls[0]!.args.configuration as { revision: string }).revision;
  assert.match(configurationRevision, /^[a-f0-9]{64}$/);
  const request = { configurationRevision, operationId: "fixture-operation", runId: "fixture-run", token: "fixture-token", callbacks: "00000000-0000-4000-8000-000000000001", lane: "foreground", cwd: data, sessionDir: data, sessionId: null, prompt: "fixture", systemPrompt: "", resources: "configured", deadline: null };
  const kernel = async (id: string, args: Record<string, unknown>) => (await tool({ id, args, caller: { kind: "kernel" } })).result;
  assert.deepEqual(await kernel("start", request), { operationId: request.operationId });
  assert.equal(runs[0]!.providerOptions!.thinking, "high"); assert.equal(configurations[0]!.model, "local/fixture");
  assert.deepEqual(await kernel("native", { operationId: request.operationId, request: { type: "future_feature", "opaque-key": null } }), { response: { type: "response", request: { type: "future_feature", "opaque-key": null }, instance: 1 } });
  assert.equal(configurations.length, 1); assert.equal(starts, 1);
  const context = { query: "context", version: 1, operationId: request.operationId, args: {} };
  assert.deepEqual(await kernel("inspect", context), { query: "context", version: 1, data: { windowTokens: 100_000, usedTokens: null } });
  const inspect = { query: "models", version: 1, args: {}, configurationRevision };
  const cursor = `${configurationRevision}:page:two`;
  assert.deepEqual(await kernel("inspect", inspect), { query: "models", version: 1,
    data: { defaultModel: "local/fixture", nextCursor: cursor, models: firstPage("local/fixture") } });
  const { revision } = (await tool({ id: "configure", args: { config: { model: "other/model" } }, caller: { kind: "owner" }, call: { id: "configure-owner" } })).result as { revision: string };
  assert.notEqual(revision, configurationRevision);
  await assert.rejects(kernel("inspect", { ...inspect, configurationRevision: revision, args: { cursor } }), { code: "conflict" });
  assert.deepEqual(await kernel("inspect", { ...inspect, args: { cursor } }), { query: "models", version: 1,
    data: { defaultModel: "local/fixture", nextCursor: null, models: [model("tail/model")] } });
  const current = { ...inspect, configurationRevision: revision };
  assert.deepEqual(await kernel("inspect", current), { query: "models", version: 1,
    data: { defaultModel: "other/model", nextCursor: `${revision}:page:two`, models: firstPage("other/model") } });
  assert.deepEqual(catalogs, ["local/fixture", "other/model"]);
  failCatalog = failHealth = true;
  const logs: unknown[] = [];
  const log = console.error, now = Date.now;
  const afterExpiry = now() + 60_001;
  Date.now = () => afterExpiry;
  console.error = (line: string) => logs.push(JSON.parse(line));
  try {
    assert.deepEqual(await kernel("health", {}), { name: "pi", supportsRunModel: true, complete: false, available: false, sandboxed: false,
      error: "Pi configuration or host bridge is unavailable" });
    await assert.rejects(kernel("inspect", current), { code: "unavailable", message: "Pi model catalog is unavailable" });
    assert.deepEqual(logs, [
      { component: "pi", event: "health_unavailable", error: "synthetic internal health failure" },
      { component: "pi", event: "model_inspection_failed", error: "Error: synthetic internal catalog failure" },
    ]);
  } finally { console.error = log; Date.now = now; }
  await assert.rejects(kernel("native", { operationId: request.operationId, request: { type: "backend_failure" } }),
    { code: "unknown", message: "Pi operation remains unconfirmed" });
  const workspace = join(data, "workspaces");
  const path = join(workspace, "notes.txt");
  await mkdir(workspace);
  await writeFile(path, "original");
  const inspectFile = (query: string, args: Record<string, unknown> = {}, other: Record<string, unknown> = {}) =>
    kernel("inspect", { query, args, version: 1, configurationRevision: revision, ...other });
  for (const [query, other] of [["unknown", {}], ["file", { operationId: request.operationId }], ["preview", { version: 2 }]] as const) {
    await assert.rejects(inspectFile(query, { path }, other), { code: "invalid" });
  }
  const environment = await inspectFile("environment") as { data: { locality: string; defaultCwd: string } };
  assert.equal(environment.data.locality, "local");
  assert.equal(environment.data.defaultCwd, workspace);
  const listing = await inspectFile("directories", { path: workspace }) as { data: { currentPath: string; parentPath: string | null } };
  assert.equal(listing.data.currentPath, workspace);
  const file = await inspectFile("file", { path, maxBytes: 8 }) as { data: { resolvedPath: string; chunk: string; eof: boolean } };
  assert.deepEqual([file.data.resolvedPath, file.data.chunk, file.data.eof], [path, "original", true]);
  await assert.rejects(inspectFile("file", { path: join(workspace, "missing.txt") }), { code: "not_found" });
  const preview = async (args: Record<string, unknown>) => {
    const { data: capture } = await inspectFile("preview", args) as { data: { port: number; ref: string } };
    return `http://127.0.0.1:${capture.port}/${capture.ref}`;
  };
  const metadata = await preview({ action: "stat", path });
  const { revision: fileRevision } = await (await fetch(metadata)).json() as { revision: string };
  assert.equal(typeof fileRevision, "string");
  assert.equal((await fetch(metadata)).status, 404);
  const content = await preview({ action: "content", path, revision: fileRevision });
  assert.equal(await (await fetch(content)).text(), "original");
  await writeFile(path, "changed contents");
  assert.equal((await fetch(await preview({ action: "content", path, revision: fileRevision }))).status, 409);
  await writeFile(join(data, "configuration.json"), "invalid configuration");
  await writeFile(join(data, "session.jsonl"), JSON.stringify({ type: "message", message: { role: "assistant", content: "retained reply" } }) + "\n");
  assert.deepEqual(await kernel("transcript", { sessionDir: data, limit: 1 }), [{ id: "session.jsonl:0:0", messageId: "session.jsonl:0", at: "", kind: "text", text: "retained reply" }]);
  finish({ outcome: "finished", sessionId: null, error: null });
  disconnect();
}
