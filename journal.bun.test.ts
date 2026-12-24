import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeJournal } from "@chrona-org/provider-kit/drivers/pi/journal";

test("writeJournal admits one exclusive claim and durably replaces it with the full outcome", async () => {
  const data = await mkdtemp(join(tmpdir(), "chrona-pi-journal-"));
  try {
    const directory = join(data, "operations"), path = join(directory, "operation.json");
    await mkdir(directory, { mode: 0o700 });
    const claims = [{ digest: "a".repeat(64) }, { digest: "b".repeat(64) }];
    const attempts = await Promise.allSettled(claims.map(claim => writeJournal(path, claim, true)));
    expect(attempts.filter(attempt => attempt.status === "fulfilled")).toHaveLength(1);
    const winner = claims[attempts.findIndex(attempt => attempt.status === "fulfilled")]!;
    expect(attempts.find(attempt => attempt.status === "rejected")).toMatchObject({ reason: { code: "EEXIST" } });
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual(winner);

    const settled = { ...winner, outcome: { outcome: "finished", sessionId: "session-1", error: null },
      completion: { text: "转录🙂", inputTokens: null, outputTokens: 2 },
    };
    await writeJournal(path, settled);
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual(settled);
    expect(await readdir(directory)).toEqual(["operation.json"]);
    if (process.platform !== "win32") expect((await stat(path)).mode & 0o777).toBe(0o600);
    await expect(writeJournal(path, claims[0], true)).rejects.toMatchObject({ code: "EEXIST" });
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual(settled);
  } finally { await rm(data, { recursive: true, force: true }); }
});
