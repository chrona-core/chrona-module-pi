import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { agentProviderCapabilitiesSchema, agentProviderRegisterInput } from "@chrona/contracts/steward";
import type { AgentDriver } from "../chrona-provider-kit/src/driver";
import { createDirectoryBrowser } from "../chrona-provider-kit/src/transport/directories";
import { createRemoteClient } from "../chrona-provider-kit/src/transport/remote-client";
import { createRemoteDaemon } from "../chrona-provider-kit/src/transport/remote-daemon";
import { manifest } from "./build";
import { createConfiguration } from "./configuration";
import { createRegistration, REGISTRATION } from "./registration";

test("agent.register advertises only archived revisions in the order settings are saved", async () => {
  const data = await mkdtemp(join(tmpdir(), "chrona-pi-registration-"));
  const first = Promise.withResolvers<void>(), acknowledge = Promise.withResolvers<void>();
  const registered: ReturnType<typeof agentProviderRegisterInput.parse>[] = [];
  let saves: Promise<unknown>[] = [];
  try {
    const profile = join(data, "profile");
    await mkdir(profile);
    const configuration = createConfiguration(data, { agentDir: profile, chronaExtension: "", agentUrl: "" });
    const registration = createRegistration(configuration, async (target, args) => {
      expect(target).toBe("agent.register");
      const declaration = agentProviderRegisterInput.parse(args);
      const revision = declaration.configuration?.revision;
      expect(revision).toMatch(/^[a-f0-9]{64}$/);
      const archived = await createConfiguration(data, { agentDir: profile, chronaExtension: "", agentUrl: "" }).snapshot(revision);
      const expected = registered.length === 0 ? "fixture/first" : "fixture/second";
      expect(archived.config).toEqual({ model: expected });
      registered.push(declaration);
      if (registered.length === 1) {
        first.resolve();
        await acknowledge.promise;
      }
      return {};
    });
    const saveFirst = registration.configure({ config: { model: "fixture/first" } });
    saves = [saveFirst];
    await Promise.race([first.promise, saveFirst]);
    const saveSecond = registration.configure({ config: { model: "fixture/second" } });
    saves.push(saveSecond);
    expect((await configuration.configure({ view: true })).config).toEqual({ model: "fixture/first" });
    expect(registered).toHaveLength(1);
    acknowledge.resolve();
    const revisions = (await Promise.all([saveFirst, saveSecond])).map(saved => saved.revision);
    expect(revisions[0]).not.toBe(revisions[1]);
    expect(registered).toEqual(revisions.map(revision => ({ ...REGISTRATION, configuration: { tool: "settings", revision } })));
    const tools = new Map(manifest().tools.map(tool => [tool.name, tool]));
    for (const endpoint of Object.values(REGISTRATION.endpoints)) expect(tools.get(endpoint)?.visibility).toEqual(["kernel"]);
    expect(tools.get("settings")?.visibility).toEqual(["owner"]);
  } finally {
    acknowledge.resolve();
    await Promise.allSettled(saves);
    await rm(data, { recursive: true, force: true });
  }
});

test("Pi 0.85.0 does not advertise restricted delegation", async () => {
  const data = await mkdtemp(join(tmpdir(), "chrona-pi-legacy-registration-"));
  try {
    const configuration = createConfiguration(data, { expectedVersion: "0.85.0", agentDir: data, chronaExtension: "", agentUrl: "" });
    const registered: ReturnType<typeof agentProviderRegisterInput.parse>[] = [];
    const registration = createRegistration(configuration, async (_target, args) => {
      registered.push(agentProviderRegisterInput.parse(args));
      return {};
    });
    await registration.activate();
    expect(registered[0]?.capabilities.conversation).toBe(true);
    expect(registered[0]?.capabilities.restrictedDelegation).toBeUndefined();
  } finally { await rm(data, { recursive: true, force: true }); }
});

test("remote Pi health maps availability and directory policy to its supported capabilities", async () => {
  const root = await mkdtemp(join(tmpdir(), "chrona-pi-remote-capabilities-"));
  const token = "synthetic-remote-capability-fixture";
  try {
    const workspace = join(root, "workspace");
    await mkdir(workspace);
    const browsers = await Promise.all([createDirectoryBrowser(workspace), createDirectoryBrowser(workspace, [workspace])]);
    const capabilities = agentProviderCapabilitiesSchema.parse({
      conversation: true, completion: false, native: false, images: false, interactions: false, resume: true, liveTranscript: true,
    });
    await fc.assert(fc.asyncProperty(fc.boolean(), fc.boolean(), fc.boolean(), async (available, restricted, hook) => {
      const directories = browsers[Number(restricted)]!;
      const health = {
        name: "Pi", supportsRunModel: true, complete: false, available, sandboxed: false,
        error: available ? null : "Fixture unavailable", hostname: "fixture", platform: process.platform,
        workspaceRoot: directories.defaultCwd, ...(hook ? { beforeAgentStart: true as const } : {}),
      };
      const driver: AgentDriver = {
        async health() { return health; },
        async listModels() { throw new Error("Health must not list models"); },
        async startSession() { throw new Error("Health must not start a session"); },
      };
      const daemon = createRemoteDaemon({ driver, token, journal: join(root, "remote.db"), directories });
      try {
        const transport = Object.assign((input: RequestInfo | URL, init?: RequestInit) => daemon.fetch(new Request(input, init)), {
          preconnect() { throw new Error("Unexpected preconnect"); },
        });
        const client = createRemoteClient("http://fixture.invalid", token, transport);
        expect(await client.health()).toEqual({ ...health, drivers: [{
          driver: "pi", label: "Pi", available, capabilities, workspaceRoot: health.workspaceRoot,
          directoryPolicy: restricted ? { mode: "restricted", allowedRoots: [health.workspaceRoot] } : { mode: "unrestricted", allowedRoots: [] },
        }] });
      } finally { daemon.close(); }
    }), { numRuns: 30, examples: [[true, false, false], [false, true, true]] });
  } finally { await rm(root, { recursive: true, force: true }); }
});
