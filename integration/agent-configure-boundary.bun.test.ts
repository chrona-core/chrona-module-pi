import { installTestModuleVersion } from "../../Chrona/packages/kernel/src/__testing__/module-release-test-fixture";
import { expect, test } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { moduleManifestSchema } from "../../Chrona/packages/contracts/src/steward";
import { agentFixture } from "./agent-application.fixtures";
import { callSync, kernelOrigin, type CallOrigin } from "../../Chrona/packages/kernel/src/modules/module-calls";
import { createRuns } from "../../Chrona/packages/kernel/src/execution/runs";
import { startLocalProvider } from "../../Chrona/packages/kernel/src/execution/local-runtime";

type Fixture = Awaited<ReturnType<typeof agentFixture>>;
function owner(f: Fixture): CallOrigin { return { ...kernelOrigin(f.workspaceId), caller: { kind: "owner", via: null } }; }
async function consumer(f: Fixture, name: string, uses = ["agent.run", "agent.read", "agent.stop"]) {
  const source = `import {chrona,on} from 'chrona';on('tool',async t=>({result:await chrona.call({moduleId:chrona.dependencies.pi,tool:'configure'},t.args)}));`;
  const manifest = moduleManifestSchema.parse({ manifestVersion: 1, version: "0.1.0", name, entry: "index.ts", tests: ["test.ts"], effects: [], uses,
    tools: [{ name: "configure-pi", description: "Configure the provider", visibility: ["owner"], parameters: { type: "object", properties: {} }, output: {} }] });
  const module = await f.ports.db.module.create({ data: { workspaceId: f.workspaceId, name, status: "active" } });
  const hash = await installTestModuleVersion(f.ports, module, manifest, name, source);
  return { ...kernelOrigin(f.workspaceId), caller: { kind: "module" as const, module: name, moduleId: module.id, hash } };
}

test("Pi settings come from a generation and direct replacements are rejected", async () => {
  const f = await agentFixture();
  try {
    const configure = async (args: unknown) => (await callSync(f.ports, owner(f), "pi.configure", args)).output as { config: unknown; revision: string; effective: unknown };
    const initial = await configure({});
    const profile = join(f.root, "profile");
    expect(initial).toMatchObject({ config: { profile }, effective: { profile, profileSource: "configuration" } });
    const config = { model: "fake/fast", thinking: "low" };
    await f.selectSettings(config);
    const configured = await configure({});
    expect(configured).toMatchObject({ config, effective: { model: "fake/fast", modelSource: "configuration", thinking: "low" } });
    expect(configured.revision).not.toBe(initial.revision);
    await expect(configure({ config: { model: "" } })).rejects.toMatchObject({ code: "invalid" });
    expect(await configure({})).toEqual(configured);
    await f.selectSettings();
    expect(await configure({})).toMatchObject({ config: { profile }, revision: initial.revision });
    const provider = await f.ports.db.agentProvider.findUniqueOrThrow({ where: { workspaceId_id: { workspaceId: f.workspaceId, id: "pi" } } });
    expect(provider.declaration).toMatchObject({ configuration: { tool: "settings", revision: initial.revision } });
    expect(await f.ports.db.moduleCall.count({ where: { method: "model" } })).toBe(0);
    expect(await f.ports.db.providerLaunch.count()).toBe(0);
  } finally { await f.close(); }
}, 30000);

test("Pi configure accepts matching uses and rejects undeclared, stale, forged, foreign and inactive module callers", async () => {
  const f = await agentFixture();
  try {
    const wildcard = await consumer(f, "config-owner", ["*"]), exact = await consumer(f, "config-exact", ["pi.configure"]);
    const ordinary = await consumer(f, "config-reader", ["pi.models"]);
    const config = { model: "fake/fast", thinking: "low" };
    await f.selectSettings(config);
    expect((await callSync(f.ports, wildcard, "pi.configure", {})).output).toMatchObject({ config });
    expect((await callSync(f.ports, exact, "pi.configure", {})).output).toMatchObject({ config });
    expect((await callSync(f.ports, owner(f), "config-owner.configure-pi", {})).output).toMatchObject({ config });
    const foreignWorkspace = await f.ports.db.workspace.create({ data: { name: "foreign-config" } });
    const foreign = await consumer({ ...f, workspaceId: foreignWorkspace.id }, "foreign-config-owner", ["*"]);
    const identity = { moduleId: wildcard.caller.moduleId, hash: wildcard.caller.hash };
    const version = await f.ports.db.moduleVersion.findUniqueOrThrow({ where: { moduleId_hash: identity } });
    await f.ports.db.moduleVersion.create({ data: { moduleId: identity.moduleId, hash: "approved-old", manifest: version.manifest!, source: "user", status: "approved", intent: {}, report: {} } });
    for (const origin of [ordinary,
      { ...wildcard, caller: { ...wildcard.caller, hash: "approved-old" } },
      { ...wildcard, caller: { ...wildcard.caller, hash: "forged" } },
      { ...wildcard, caller: { ...wildcard.caller, module: "forged-name" } },
      { ...foreign, workspaceId: f.workspaceId }]) {
      await expect(callSync(f.ports, origin, "pi.configure", { clear: true })).rejects.toMatchObject({ code: "forbidden" });
    }
    await f.ports.db.moduleVersion.update({ where: { moduleId_hash: identity }, data: { status: "rejected" } });
    await expect(callSync(f.ports, wildcard, "pi.configure", { clear: true })).rejects.toMatchObject({ code: "forbidden" });
    await f.ports.db.moduleVersion.update({ where: { moduleId_hash: identity }, data: { status: "approved" } });
    await f.ports.db.module.update({ where: { id: identity.moduleId }, data: { status: "paused" } });
    await expect(callSync(f.ports, wildcard, "pi.configure", { clear: true })).rejects.toMatchObject({ code: "forbidden" });
    expect((await callSync(f.ports, owner(f), "pi.configure", {})).output).toMatchObject({ config });
  } finally { await f.close(); }
}, 30000);

test("[PI-007] [KERNEL-226] online reload preserves queued launches and context continuations on their admitted profile", async () => {
  const f = await agentFixture();
  try {
    await f.ports.db.run.update({ where: { id: f.input.runId }, data: { status: "cancelled", stopStatus: "confirmed" } });
    const caller = await consumer(f, "snapshot-consumer");
    const call = async (tool: string, args: unknown, key: string) => (await callSync(f.ports, caller, "agent." + tool, args, { key })).output as { runId: string; contextId: string };
    const oldProfile = join(f.root, "old-profile"), newProfile = join(f.root, "new-profile");
    await mkdir(oldProfile); await mkdir(newProfile);
    const configure = async (profile: string, model: string) => {
      const current = (await callSync(f.ports, owner(f), "modules.compatibility", { currentGeneration: true })).output as {
        generation: { baseline: string; last: { revision: string } } };
      const generation = { baseline: current.generation.baseline, revision: current.generation.last.revision,
        change: { name: "pi", settings: { profile, model, thinking: "low" } } };
      const preview = (await callSync(f.ports, owner(f), "modules.compatibility", { generation })).output as { generation: { planId: string } };
      const registrations = () => f.ports.db.moduleRun.count({ where: { moduleId: f.module.id, triggerId: "register", exitCode: 0 } });
      const before = await registrations();
      await callSync(f.ports, owner(f), "modules.switch", { generation, planId: preview.generation.planId }, { key: crypto.randomUUID() });
      for (let i = 0; i < 150 && await registrations() === before; i++) await Bun.sleep(20);
      expect(await registrations()).toBe(before + 1);
      return (await callSync(f.ports, owner(f), "pi.configure", {})).output as { revision: string };
    };
    const old = await configure(oldProfile, "fake/old");
    const request = { providerId: "pi", prompt: "Offline pinned settings", lane: "background" };
    for (const forged of [{ configurationRevision: "forged" }, { config: { profile: newProfile, model: "fake/forged" } }]) {
      await expect(call("run", { ...request, ...forged }, "forged-configuration")).rejects.toMatchObject({ code: "invalid" });
    }
    const admitted = await call("run", request, "old");
    const changed = await configure(newProfile, "fake/new");
    expect(changed.revision).not.toBe(old.revision);
    const binding = await f.ports.db.agentRunProvider.findUniqueOrThrow({ where: { runId: admitted.runId } });
    expect(binding.declaration).toMatchObject({ configuration: { revision: old.revision } });
    const runs = createRuns(f.ports, f.workspaceId), run = (await runs.claimNext("background"))!;
    expect(run.id).toBe(admitted.runId);
    const raw: unknown[] = [];
    const handle = await startLocalProvider(f.ports, f.workspaceId, { ...f.input, runId: run.id, token: run.token, lane: "background", cwd: run.cwd, deadline: run.deadlineAt,
      events: { async progress() {}, async usage() {}, async resources() {}, async question() { return { decision: "cancel" }; }, async raw(value) { raw.push(value); } } });
    expect(raw).toContainEqual(expect.objectContaining({ type: "chrona_configuration", configurationRevision: old.revision, effective: expect.objectContaining({ profile: oldProfile, model: "fake/old", thinking: "low" }) }));
    await handle.abort(); await runs.finish(run.id, await handle.done, { stopEvidence: "provider_exited" });
    const continued = await call("run", { ...request, contextId: admitted.contextId }, "continued");
    const fresh = await call("run", request, "fresh");
    expect((await f.ports.db.agentRunProvider.findUniqueOrThrow({ where: { runId: continued.runId } })).revision).toBe(binding.revision);
    expect((await f.ports.db.agentRunProvider.findUniqueOrThrow({ where: { runId: fresh.runId } })).declaration).toMatchObject({ configuration: { revision: changed.revision } });
    expect(fresh.contextId).not.toBe(admitted.contextId);
  } finally { await f.close(); }
}, 30000);
