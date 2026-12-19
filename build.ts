import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stageModuleMaterial } from "@chrona-org/provider-kit/shell/module-material";
import { z } from "zod";
import { runtimeTranscriptManifestSchema } from "@chrona-org/provider-kit/contracts";
import { toolSchemas, transcriptPageSchema } from "./schema";

export { parameter as parameters } from "@chrona-org/provider-kit/shell/manifest";
import { providerManifest, type ProviderTool } from "@chrona-org/provider-kit/shell/manifest";

const transcriptManifestReply = z.union([
  runtimeTranscriptManifestSchema,
  transcriptPageSchema.extend({ items: runtimeTranscriptManifestSchema }),
]);

export function manifest() {
  const descriptions: Record<string, string> = {
    settings: "读取或保存 Pi 声明式设置",
    configure: "读取或替换当前用户的 Pi 配置目录、模型和思考强度",
    models: "从所选本地 Pi 配置发现模型选项，不调用模型",
  };
  const endpoints = Object.fromEntries(Object.entries(toolSchemas).map(([name, [input, output]]) => [name, {
    input, output: name === "transcript" ? transcriptManifestReply : output, description: descriptions[name] ?? `Pi ${name}: kernel-bound provider endpoint`,
    visibility: name === "worktree" ? "modules" : descriptions[name] ? "owner" : "kernel",
    ...(name === "worktree" ? { description: "创建已确认 HEAD 的独立工作树，仅限 Chat", agentTool: false, agentCallable: false, idempotent: true } : {}), ...(name === "inspect" || name === "transcript" ? { readOnly: true } : {}),
    ...(name === "settings" || name === "configure" ? { agentTool: false } : {}),
  } satisfies ProviderTool]));
  const base = providerManifest({ name: "pi", description: "Pi 执行提供方：管理进程、会话、原生协议和当前用户的配置资源。可选预装应用。",
    entry: "index.ts", keepAlive: true, activated: true, uses: ["agent.register", "runtime-callback.event", "runtime-callback.before-agent-start", "tool-delegation.invoke"],
    effects: ["network"], data: { schema: 1 }, tests: ["test-entry.ts"],
  }, endpoints);
  return { manifestVersion: 1, version: "0.1.0", provides: { provider: "1.0.0" }, requires: { "kernel.agent": "^1.0.0" },
    ...base, tools: base.tools.map(tool => tool.visibility.includes("kernel") || tool.visibility.includes("modules")
      ? { ...tool, contract: "provider" } : tool) };
}
export async function buildPiApplication(outputDir = import.meta.dir, sourceDir = outputDir) {
  await mkdir(outputDir, { recursive: true });
  if (!process.env.CHRONA_BUILD_SOURCE_COMMIT) {
    await writeFile(join(outputDir, "module.json"), JSON.stringify(manifest(), null, 2) + "\n");
  }
  const result = await Bun.build({ entrypoints: [join(sourceDir, "runtime.ts"), join(sourceDir, "test.ts")], target: "bun", minify: true,
    external: ["chrona", "zod"], outdir: outputDir, naming: "[name].js",
    plugins: [{ name: "chrona-build-inputs", setup(builder) {
      // Only redirect the application's direct imports. Bun resolves SDK imports from inside the kit.
      builder.onResolve({ filter: /^@chrona-org\/provider-kit(?:\/|$)/ }, args => ({
        path: Bun.resolveSync(args.path, import.meta.dir),
      }));
    } }] });
  if (!result.success) throw new AggregateError(result.logs, "Pi module build failed");
  const tools = fileURLToPath(import.meta.resolve("@chrona-org/provider-kit/drivers/pi/resources/chrona-tools"));
  const extensions = await Bun.build({ entrypoints: [tools, join(sourceDir, "adapter/resources/browser-tools.ts")],
    target: "node", outdir: join(outputDir, "adapter/resources"), naming: "[name].mjs" });
  if (!extensions.success) throw new AggregateError(extensions.logs, "Pi tool extension build failed");
  for (const name of ["runtime.js", "test.js"]) {
    const path = join(outputDir, name); await writeFile(path, (await readFile(path, "utf8")).replace(/[\t ]+$/gm, ""));
  }
  if (!process.env.CHRONA_BUILD_SOURCE_COMMIT) {
    await writeFile(join(outputDir, "index.ts"), 'import "./runtime.js";\n');
    await writeFile(join(outputDir, "test-entry.ts"), 'import "./test.js";\n');
  }
}
export async function packagePiApplication(output = import.meta.dir) {
  const directory = resolve(output);
  await buildPiApplication(directory);
  const licenses = await Promise.all(["@chrona-org/provider-kit/contracts/LICENSE", "@chrona-org/provider-kit/LICENSE"].map(path =>
    readFile(fileURLToPath(import.meta.resolve(path)), "utf8")));
  await writeFile(join(directory, "THIRD-PARTY-NOTICES.txt"), licenses.join("\n"));
  return stageModuleMaterial(directory, { sourceDirectory: directory,
    source: ["LICENSE", "README.md", "adapter/resources/browser-tools.ts", "application.ts", "browser.ts", "build.ts",
      "bun.lock", "completions.ts", "configuration.ts", "docs/behavior-spec.md", "host-recovery.ts", "host.ts", "index.ts",
      "journal.ts", "meta.json", "module.json", "operations.ts", "package.json", "patches/provider-kit-0.3.0.patch", "registration.ts", "runtime.ts",
      "schema.ts", "test-entry.ts", "test.ts", "tsconfig.json"],
    artifacts: ["runtime.js", "test.js", "adapter/resources/chrona-tools.mjs", "adapter/resources/browser-tools.mjs", "THIRD-PARTY-NOTICES.txt"],
    build: { commands: ["bun build.ts"], toolchain: `Bun ${Bun.version}`, target: "bun" } });
}
if (import.meta.main) await packagePiApplication(process.argv[2] ?? import.meta.dir);
