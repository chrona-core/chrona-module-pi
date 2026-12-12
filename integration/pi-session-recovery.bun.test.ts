import { expect, test } from "bun:test";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPiProvider, launchPiProcess } from "@chrona-org/provider-kit/drivers/pi/adapter/index";
import { createPiApplication } from "../application";
import { toolSchemas } from "../schema";

const kernel = { kind: "kernel" };
const at = "2026-11-11T00:00:00.000Z";
const token = "synthetic-session-run-token";
const sessionId = "fixture-session";
const previousPrompt = "Synthetic private prompt";
const previousInput = { kind: "user", at, inputDigest: new Bun.CryptoHasher("sha256").update(previousPrompt).digest("hex") };
const exitModes = [
  { prompt: "exit-zero", disposition: { code: 0, signal: null } },
  { prompt: "exit-nonzero", disposition: { code: 7, signal: null } },
  { prompt: "exit-signal", disposition: { code: null, signal: "SIGTERM" } },
];

async function fixture() {
  const data = await mkdtemp(join(await realpath(tmpdir()), "chrona-pi-session-recovery-"));
  const profile = join(data, "profile"), cwd = join(data, "work"), sessionDir = join(data, "sessions");
  const command = join(data, "pi"), extension = join(data, "extension.ts");
  const history = join(sessionDir, "historical-turns.jsonl");
  const applications: ReturnType<typeof createPiApplication>[] = [];
  const exits: ReturnType<typeof launchPiProcess>["closed"][] = [];
  async function close() {
    try { await Promise.all(applications.map(application => application.stop())); }
    finally { await rm(data, { recursive: true, force: true }); }
  }
  function create() {
    const application = createPiApplication({
      data, options: { command, agentDir: profile, expectedVersion: "1.5.2", chronaExtension: extension, agentUrl: "http://fixture.invalid" },
      createProvider: options => createPiProvider({ ...options, launch(input) {
        const child = launchPiProcess(input);
        if (input.args.includes("--session-dir")) exits.push(child.closed);
        return child;
      } }),
      async call() { return {}; },
    });
    applications.push(application);
    return application;
  }
  try {
    await Promise.all([profile, cwd, sessionDir].map(dir => mkdir(dir)));
    await writeFile(extension, "");
    const message = (role: string, content: string) => ({ type: "message", timestamp: at, message: { role, content } });
    await writeFile(history, [
      { type: "session", version: 3, id: sessionId, cwd },
      message("assistant", "Previous answer"),
      message("user", previousPrompt),
      message("assistant", "Earlier tool summary"),
    ].map(record => JSON.stringify(record) + "\n").join(""));
    await writeFile(command, `#!${process.execPath}
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('1.5.2'); process.exit(0); }
const id = args[args.indexOf('--session-id') + 1];
const file = join(args[args.indexOf('--session-dir') + 1], 'historical-turns.jsonl');
const header = JSON.parse(readFileSync(file, 'utf8').split('\\n')[0]);
if (header.id !== id || header.cwd !== process.cwd()) throw new Error('Resume identity changed');
const emit = value => console.log(JSON.stringify(value));
const replies = {
  get_state: { sessionId: id, isStreaming: false, isCompacting: false, pendingMessageCount: 0 },
  get_commands: { commands: [] }, get_session_stats: {}, prompt: {},
};
for await (const line of createInterface({ input: process.stdin })) {
  const request = JSON.parse(line);
  emit({ type: 'response', id: request.id, command: request.type, success: true, data: replies[request.type] });
  if (request.type !== 'prompt') continue;
  emit({ type: 'agent_start' });
  if (request.message.startsWith('exit-')) {
    process.stderr.write('Fixture stopped ' + ${JSON.stringify(token)}, () => {
      if (request.message === 'exit-signal') process.kill(process.pid, 'SIGTERM');
      else process.exit(request.message === 'exit-zero' ? 0 : 7);
    });
    continue;
  }
  const message = { role: 'assistant', content: [{ type: 'text', text: 'Resumed answer 检查🙂' }] };
  appendFileSync(file, JSON.stringify({ type: 'message', timestamp: ${JSON.stringify(at)}, message }) + '\\n');
  emit({ type: 'message_end', message });
  emit({ type: 'agent_end', messages: [message] });
  emit({ type: 'agent_settled' });
}
`, { mode: 0o755 });
    const application = create();
    await application.activate();
    const { revision } = toolSchemas.configure[1].parse(await application.handle("configure", {}, { kind: "owner" }, "inspect-revision"));
    const request = { operationId: "resume", runId: "resume-run", configurationRevision: revision, token, callbacks: "00000000-0000-4000-8000-000000000001",
      lane: "foreground", cwd, sessionDir, sessionId, prompt: "Continue", systemPrompt: "", resources: "minimal", deadline: null,
    };
    return { data, application, create, request, exits, close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function status(application: ReturnType<typeof createPiApplication>, operationId: string) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const result = toolSchemas.status[1].parse(await application.handle("status", { operationId }, kernel));
    if (result.outcome || result.failure) return result;
    await Bun.sleep(10);
  }
  throw new Error(`Fixture operation ${operationId} did not settle`);
}

async function transcript(application: ReturnType<typeof createPiApplication>, sessionDir: string, limit: number, cursor?: string) {
  const page = toolSchemas.transcript[1].parse(await application.handle("transcript", { sessionDir, limit, page: true, cursor }, kernel));
  if (Array.isArray(page)) throw new Error("Expected a transcript page");
  return page;
}

test.skipIf(process.platform === "win32")("a restarted Pi application resumes the bound JSONL session and its transcript cursor", async () => {
  const f = await fixture();
  try {
    const { sessionDir } = f.request;
    const first = await transcript(f.application, sessionDir, 1);
    expect(first.items).toMatchObject([{ kind: "text", text: "Previous answer" }]);
    expect(first.nextCursor).toEqual(expect.any(String));
    await f.application.stop();
    const restarted = f.create();

    const otherCwd = join(f.data, "other-work");
    await mkdir(otherCwd);
    await restarted.handle("start", { ...f.request, operationId: "wrong-cwd", cwd: otherCwd }, kernel);
    expect(await status(restarted, "wrong-cwd")).toMatchObject({ outcome: { outcome: "failed", error: expect.stringContaining("cwd does not match") }, failure: false });
    expect(f.exits).toHaveLength(0);

    expect(await restarted.handle("start", f.request, kernel)).toEqual({ operationId: f.request.operationId });
    const resumed = await status(restarted, f.request.operationId);
    expect(resumed).toEqual({ operationId: f.request.operationId, outcome: { outcome: "finished", sessionId, error: null }, failure: false });
    expect(f.exits).toHaveLength(1);
    expect(await f.exits[0]).toEqual({ code: 0, signal: null });
    const continuation = await transcript(restarted, sessionDir, 20, first.nextCursor!);
    expect(continuation).toMatchObject({ items: [previousInput, { kind: "text", text: "Earlier tool summary" }, { kind: "text", text: "Resumed answer 检查🙂" }], nextCursor: null, gaps: [] });
    expect(JSON.stringify(continuation)).not.toContain(previousPrompt);
    expect(await transcript(restarted, sessionDir, 20)).toEqual({ items: [...first.items, ...continuation.items], nextCursor: null, gaps: [] });
    expect(new Set([...first.items, ...continuation.items].map(item => item.id)).size).toBe(4);
    expect(await f.create().handle("status", { operationId: f.request.operationId }, kernel)).toEqual(resumed);
  } finally { await f.close(); }
}, 15000);

test.skipIf(process.platform === "win32")("Pi attributes early zero, nonzero and signal exits to failed runs with durable receipts", async () => {
  const f = await fixture();
  try {
    for (const { prompt, disposition } of exitModes) {
      const request = { ...f.request, operationId: prompt, runId: prompt, prompt };
      await f.application.handle("start", request, kernel);
      const failed = await status(f.application, request.operationId);
      expect(failed).toEqual({ operationId: request.operationId, outcome: { outcome: "failed", sessionId,
        error: expect.stringContaining("Pi exited before completion. Fixture stopped [redacted]"),
      }, failure: false });
      expect(failed.outcome?.error).not.toContain(token);
      expect(await f.exits.at(-1)).toEqual(disposition);
      const restarted = f.create();
      expect(await restarted.handle("status", { operationId: request.operationId }, kernel)).toEqual(failed);
      expect(await restarted.handle("start", request, kernel)).toEqual({ operationId: request.operationId });
    }
    expect(f.exits).toHaveLength(exitModes.length);
    expect((await transcript(f.application, f.request.sessionDir, 20)).items).toMatchObject([
      { kind: "text", text: "Previous answer" }, previousInput, { kind: "text", text: "Earlier tool summary" },
    ]);
  } finally { await f.close(); }
}, 15000);
