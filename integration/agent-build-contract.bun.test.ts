import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { moduleManifestSchema } from "../../Chrona/packages/contracts/src/steward";
import { runtimeStartSchema } from "@chrona-org/provider-kit/contracts";
import { parameter as parameters } from "@chrona-org/provider-kit/shell/manifest";
import { validateToolArgs } from "../../Chrona/packages/kernel/src/modules/module-tool-contract";

test("built external Pi exposes structured kernel endpoints and owner configuration", async () => {
    const root = join(import.meta.dir, "../../release/pi");
    const manifest = moduleManifestSchema.parse(JSON.parse(await readFile(join(root, "module.json"), "utf8")));
    expect(manifest.name).toBe("pi");
    expect(manifest.register).toBe(true);
    expect(manifest.uses).toContain("agent.register");
    const start = manifest.tools.find(tool => tool.name === "start")!;
    const input = { operationId: "run", runId: "run", token: "private-token", callbacks: crypto.randomUUID(), lane: "foreground", cwd: root, sessionDir: root, sessionId: null, deadline: null, prompt: "private-prompt", systemPrompt: "", resources: "minimal", providerOptions: { model: "fixture/model", thinking: "high" } };
    expect(start.visibility).toEqual(["kernel"]);
    expect(() => validateToolArgs(start, input)).not.toThrow();
    expect(() => runtimeStartSchema.parse(input)).not.toThrow();
    for (const invalid of [{ ...input, input: "{}" }, { ...input, sessionId: 1 }, { ...input, operationId: undefined }]) {
      expect(() => validateToolArgs(start, invalid)).toThrow();
    }
    expect(manifest.tools.find(tool => tool.name === "native")!.parameters.properties).toHaveProperty("request");
    for (const name of ["settings", "configure"]) {
      expect(manifest.tools.find(tool => tool.name === name)).toMatchObject({ visibility: ["owner"], agentTool: false });
    }
    const models = manifest.tools.find(tool => tool.name === "models")!;
    expect(models.visibility).toEqual(["owner"]);
    expect(models.agentTool).toBeUndefined();
    expect(manifest.tools.some(tool => ["run", "placement", "cleanup", "work-run"].includes(tool.name))).toBe(false);
});

test("Pi manifest schemas retain null and nested structured JSON unions", () => {
  expect(parameters({ anyOf: [{ type: "string" }, { type: "null" }] })).toEqual({ anyOf: [{ type: "string" }, { type: "null" }] });
  expect(parameters({ type: "object", properties: { sessionId: { anyOf: [{ type: "string" }, { type: "null" }] }, entries: { type: "array", items: { type: "object", properties: {}, additionalProperties: true } } }, required: ["sessionId"] })).toEqual({ type: "object", properties: { sessionId: { anyOf: [{ type: "string" }, { type: "null" }] }, entries: { type: "array", items: { type: "object", properties: {}, required: [], additionalProperties: true } } }, required: ["sessionId"], additionalProperties: false });
});


test("[PI-001] Pi ships both local extensions in the independent package", async () => {
  for (const name of ["chrona-tools", "browser-tools"]) {
    const extension = await import(join(import.meta.dir, "../../release/pi/adapter/resources", name + ".mjs"));
    expect(typeof extension.default).toBe("function");
  }
});
