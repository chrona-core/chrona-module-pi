import { createHash } from "node:crypto";
import { lstat, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isModuleMaterialPath, MODULE_MATERIAL_FILE, parseModuleMaterial, type ModuleMaterial } from "../Chrona/packages/contracts/src/steward/module-material";

export async function stageModuleMaterial(moduleDir: string, input: { artifacts: string[]; build: ModuleMaterial["build"] }): Promise<ModuleMaterial> {
  if (input.artifacts.some(path => path === MODULE_MATERIAL_FILE || !isModuleMaterialPath(path))) throw new Error("Unsafe generated module artifact path");
  const files: { path: string; bytes: Buffer; executable: boolean }[] = [];
  const ignored = new Set([".git", ".serena", "node_modules", ".venv", ".chrona"]);
  async function walk(prefix: string) {
    for (const entry of await readdir(join(moduleDir, prefix), { withFileTypes: true })) {
      if (!prefix && (ignored.has(entry.name) || entry.name === MODULE_MATERIAL_FILE)) continue;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (!isModuleMaterialPath(path)) throw new Error(`Unsafe staged module path: ${path}`);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile()) files.push({ path, bytes: await readFile(join(moduleDir, path)), executable: !!((await lstat(join(moduleDir, path))).mode & 0o111) });
      else throw new Error(`Staged module material must contain regular files: ${path}`);
    }
  }
  await walk("");
  files.sort((a, b) => a.path.localeCompare(b.path));
  const generated = (path: string) => input.artifacts.some(output => path === output || path.startsWith(output + "/"));
  for (const output of input.artifacts) if (!files.some(file => file.path === output || file.path.startsWith(output + "/"))) throw new Error(`Generated module output is missing: ${output}`);
  const record = parseModuleMaterial({ schema: 1, source: files.filter(file => !generated(file.path)).map(file => file.path), artifacts: files.filter(file => generated(file.path)).map(file => ({ path: file.path, sha256: createHash("sha256").update(file.bytes).digest("hex"), ...(file.executable ? { executable: true } : {}) })), build: input.build });
  await writeFile(join(moduleDir, MODULE_MATERIAL_FILE), JSON.stringify(record, null, 2) + "\n");
  return record;
}
