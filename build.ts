import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { runtimeTranscriptManifestSchema } from "@chrona/contracts/steward";
import { toolSchemas, transcriptPageSchema } from "./schema";

export { parameter as parameters } from "../chrona-provider-kit/src/shell/manifest";
import { providerManifest, type ProviderTool } from "../chrona-provider-kit/src/shell/manifest";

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
    visibility: descriptions[name] ? "owner" : "kernel", ...(name === "inspect" || name === "transcript" ? { readOnly: true } : {}),
    ...(name === "settings" || name === "configure" ? { agentTool: false } : {}),
  } satisfies ProviderTool]));
  return providerManifest({ name: "pi", description: "Pi 执行提供方：管理进程、会话、原生协议和当前用户的配置资源。可选预装应用。",
    entry: "index.ts", keepAlive: true, activated: true, uses: ["agent.register", "runtime-callback.event", "runtime-callback.before-agent-start", "tool-delegation.invoke"],
    effects: ["network"], data: { schema: 1 }, tests: ["test-entry.ts"],
  }, endpoints);
}
export async function buildPiApplication(outputDir = import.meta.dir, sourceDir = outputDir) {
  await mkdir(outputDir, { recursive: true });
  await writeFile(join(outputDir, "module.json"), JSON.stringify(manifest(), null, 2) + "\n");
  const result = await Bun.build({ entrypoints: [join(sourceDir, "runtime.ts"), join(sourceDir, "test.ts")], target: "bun", minify: true,
    external: ["chrona", "zod"], outdir: outputDir, naming: "[name].js",
    plugins: [{ name: "chrona-build-inputs", setup(builder) {
      builder.onResolve({ filter: /^(?:\.\.\/)+chrona-provider-kit\/src\// }, args => ({ path: Bun.resolveSync(args.path.slice(args.path.indexOf("chrona-provider-kit") - 3), import.meta.dir) }));
      builder.onResolve({ filter: /^(@chrona\/(contracts|domain|logging|process)(\/|$)|chrona\/transport$)/ }, args => ({
        path: Bun.resolveSync(args.path, import.meta.dir),
      }));
    } }] });
  if (!result.success) throw new AggregateError(result.logs, "Pi module build failed");
  const extensions = await Bun.build({ entrypoints: [join(import.meta.dir, "../chrona-provider-kit/src/drivers/pi/resources/chrona-tools.ts"),
    join(sourceDir, "adapter/resources/browser-tools.ts")],
    target: "node", outdir: join(outputDir, "adapter/resources"), naming: "[name].mjs", plugins: [{ name: "chrona-sdk-transport", setup(builder) {
      builder.onResolve({ filter: /^chrona\/transport$/ }, args => ({ path: Bun.resolveSync(args.path, import.meta.dir) }));
    } }] });
  if (!extensions.success) throw new AggregateError(extensions.logs, "Pi tool extension build failed");
  for (const name of ["runtime.js", "test.js"]) {
    const path = join(outputDir, name); await writeFile(path, (await readFile(path, "utf8")).replace(/[\t ]+$/gm, ""));
  }
  await writeFile(join(outputDir, "index.ts"), 'import "./runtime.js";\n');
  await writeFile(join(outputDir, "test-entry.ts"), 'import "./test.js";\n');
}
export async function packagePiApplication(directory = import.meta.dir) {
  const { stageModuleMaterial } = await import("./dependencies");
  await buildPiApplication(directory);
  await writeFile(join(directory, "THIRD-PARTY-NOTICES.txt"),
    await readFile(join(import.meta.dir, "../Chrona/LICENSE"), "utf8"));
  return stageModuleMaterial(directory, { artifacts: ["runtime.js", "test.js", "adapter/resources/chrona-tools.mjs", "adapter/resources/browser-tools.mjs", "THIRD-PARTY-NOTICES.txt"], build: { commands: ["bun build.ts"], toolchain: `Bun ${Bun.version}`, target: "bun" } });
}
if (import.meta.main) await packagePiApplication(process.argv[2] ?? import.meta.dir);
