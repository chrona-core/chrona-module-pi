import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join} from "node:path";
import type { ModuleCall, ModuleEvent, ProviderTranscriptItem } from "@chrona-org/provider-kit/contracts";
import { moduleEventReplySchema } from "@chrona-org/provider-kit/contracts";
import { PI_TRANSCRIPT_MAX_BYTES, type PiTranscriptPage } from "@chrona-org/provider-kit/drivers/pi/adapter/index";
import { createModuleChannel } from "../Chrona/packages/kernel/src/modules/module-channel";

const now = "2026-11-11T00:00:00.000Z";
test("[PI-018] [PI-025] Pi SDK preserves model output IDs and subagent projections in tails and pages", async () => {
  const data = await mkdtemp("/tmp/chrona-pi-transcript-sdk-");
  const calls: ModuleCall[] = [];
  const channel = await createModuleChannel({ async onCall(call) {
    calls.push(call); return { id: call.id, result: { output: {} } };
  } });
  let child: ReturnType<typeof Bun.spawn> | undefined;
  try {
    const profile = join(data, "profile"), sessions = join(data, "sessions"), hugeSessions = join(data, "huge-sessions");
    const subagentSessions = join(data, "subagent-sessions");
    await mkdir(profile); await mkdir(sessions); await mkdir(hugeSessions); await mkdir(subagentSessions);
    const callId = "call_scout";
    const scoutMessages = [
      { role: "assistant", content: [{ type: "thinking", thinking: "Checking files" }, { type: "toolCall", id: callId, name: "subagent", arguments: { agent: "scout", task: "Check the fixture", async: false } }] },
      { role: "toolResult", toolName: "subagent", toolCallId: callId, isError: false, content: [{ type: "text", text: "Checked" }],
        details: { mode: "single", results: [{ agent: "scout", index: 0, task: "[prompt redacted]", exitCode: 0, finalOutput: "Checked", toolCalls: [{ text: "read fixture.txt" }] }] } },
    ];
    await writeFile(join(subagentSessions, "session.jsonl"), scoutMessages.map(message => JSON.stringify({ type: "message", timestamp: now, message })).join("\n") + "\n");
    const oversizedPrompt = JSON.stringify({ type: "message", message: { role: "user", content: "🙂".repeat(300000) } }) + "\n";
    const recentId = `oversized.jsonl:${Buffer.byteLength(oversizedPrompt)}`;
    const recent: ProviderTranscriptItem = { at: now, kind: "text", text: "recent visible answer 检查🙂", id: `${recentId}:0`, messageId: recentId };
    await writeFile(join(hugeSessions, "oversized.jsonl"), oversizedPrompt + JSON.stringify({ type: "message", timestamp: now, message: { role: "assistant", content: recent.text } }) + "\n");
    await writeFile(join(profile, "settings.json"), JSON.stringify({ defaultProvider: "fixture", defaultModel: "fixture" }));
    const expected = Array.from({ length: 93 }, (_, i): Extract<ProviderTranscriptItem, { kind: "text" }> => ({ at: now, kind: "text", text: `${i}:检查🙂` + "转录内容".repeat(260) }));
    expect(Buffer.byteLength(JSON.stringify(expected))).toBeGreaterThan(262144);
    expect(moduleEventReplySchema.parse({ id: "large", result: { result: expected } })).toEqual({ id: "large", result: { result: expected } });
    let offset = 0;
    const records = expected.map(item => {
      const record = JSON.stringify({ type: "message", timestamp: item.at, message: { role: "assistant", content: [{ type: "text", text: item.text }] } }) + "\n";
      item.messageId = `fixture.jsonl:${offset}`;
      item.id = `${item.messageId}:0`;
      offset += Buffer.byteLength(record);
      return record;
    });
    await writeFile(join(sessions, "fixture.jsonl"), records.join(""));
    const sdk = join(import.meta.dir, "../Chrona/packages/app-sdk");
    child = Bun.spawn([process.execPath, "--no-install", "--preload", join(sdk, "chrona-sdk-loader.ts"), join(import.meta.dir, "transcript-sdk.fixture.ts")], {
      cwd: import.meta.dir, stdin: "ignore", stdout: "pipe", stderr: "pipe",
      env: { ...process.env, CHRONA_SDK: sdk, CHRONA_IPC_ENDPOINT: channel.endpoint, CHRONA_IPC_TOKEN: channel.token, CHRONA_DATA: data, CHRONA_RESOURCES: JSON.stringify({ provider: { kind: "tree", area: "data" } }),
        CHRONA_MODULE_BINDINGS: JSON.stringify({ web: "web-fixture" }) },
    });
    const event = (id: string, args: Record<string, unknown>): ModuleEvent => ({ now, params: {}, bindings: { web: "web-fixture" }, trigger: { kind: "tool", id, firedAt: now, args, caller: { kind: "kernel" } } });
    async function tool(id: string, args: Record<string, unknown>) {
      const reply = await channel.send(event(id, args), 2000);
      expect(moduleEventReplySchema.safeParse(reply).success).toBe(true);
      return reply;
    }
    const activation = await channel.send({ now, params: { profile }, bindings: { web: "web-fixture" }, trigger: { kind: "register", id: "register", firedAt: now } }, 5000);
    expect(activation).toHaveProperty("result");
    const registration = calls.find(call => call.method === "call" && call.params.target === "agent.register");
    if (!registration || registration.method !== "call") throw new Error("Pi did not register");
    const revision = (registration.params.args.configuration as { revision: string }).revision;
    const operationId = "live-during-transcript";
    const request = { configurationRevision: revision, operationId, runId: "fixture-run", token: "fixture-token", callbacks: "00000000-0000-4000-8000-000000000001", lane: "foreground", cwd: data, sessionDir: sessions, sessionId: null, prompt: "fixture", systemPrompt: "", resources: "configured", deadline: null };
    expect(await tool("start", request)).toMatchObject({ result: { result: { operationId } } });
    const bounded = await tool("transcript", { sessionDir: sessions, limit: 300 });
    if ("error" in bounded) throw new Error(bounded.error);
    const tail = bounded.result.result as ProviderTranscriptItem[];
    expect(tail[0]).toMatchObject({ kind: "text", text: expect.stringContaining("[Pi transcript gap]") });
    expect(tail.length).toBeGreaterThan(1);
    expect(tail.slice(1)).toEqual(expected.slice(-(tail.length - 1)));
    expect(Buffer.byteLength(JSON.stringify(tail))).toBeLessThanOrEqual(PI_TRANSCRIPT_MAX_BYTES);
    const recentReply = await tool("transcript", { sessionDir: hugeSessions, limit: 300 });
    if ("error" in recentReply) throw new Error(recentReply.error);
    const recentTail = recentReply.result.result as ProviderTranscriptItem[];
    expect(recentTail).toHaveLength(2);
    expect(recentTail[0]).toMatchObject({ kind: "text", text: expect.stringContaining("Earlier source content was not inspected") });
    expect(recentTail[1]).toEqual(recent);
    expect(Buffer.byteLength(JSON.stringify(recentTail))).toBeLessThanOrEqual(PI_TRANSCRIPT_MAX_BYTES);
    expect(await tool("status", { operationId })).toMatchObject({ result: { result: { operationId, outcome: null, failure: false } } });
    await channel.ping(1000);
    const received: ProviderTranscriptItem[] = [];
    let cursor: string | undefined, pages = 0;
    do {
      const reply = await tool("transcript", { sessionDir: sessions, limit: 300, page: true, ...(cursor ? { cursor } : {}) });
      if ("error" in reply) throw new Error(reply.error);
      const page = reply.result.result as unknown as PiTranscriptPage;
      expect(Buffer.byteLength(JSON.stringify(page))).toBeLessThanOrEqual(PI_TRANSCRIPT_MAX_BYTES);
      expect(page.gaps).toEqual([]); received.push(...page.items);
      expect(await tool("status", { operationId })).toMatchObject({ result: { result: { outcome: null, failure: false } } });
      cursor = page.nextCursor ?? undefined;
      if (++pages > 10) throw new Error("Pagination did not finish");
    } while (cursor);
    expect(pages).toBeGreaterThan(1); expect(received).toEqual(expected);
    const subagent = { id: callId, title: "scout", execution: "provider", depth: 1, status: "completed", summary: "Checked", steps: [{ kind: "tool", text: "read fixture.txt" }] };
    const rows = [{ kind: "text", thinking: true, text: "Checking files" }, { kind: "tool", callId, subagent }, { kind: "result", callId, subagent }];
    expect(await tool("transcript", { sessionDir: subagentSessions, limit: 30 })).toMatchObject({ result: { result: rows } });
    expect(await tool("transcript", { sessionDir: subagentSessions, limit: 30, page: true })).toMatchObject({ result: { result: { items: rows, gaps: [], nextCursor: null } } });
    expect(await tool("native", { operationId, request: { type: "fixture_identity" } })).toMatchObject({ result: { result: { response: { starts: 1 } } } });
    expect(await tool("abort", { operationId })).toMatchObject({ result: { result: { requested: true } } });
    let status = await tool("status", { operationId });
    for (let attempt = 0; attempt < 100 && "result" in status && !(status.result.result as { outcome: unknown }).outcome; attempt++) {
      await Bun.sleep(5); status = await tool("status", { operationId });
    }
    expect(status).toMatchObject({ result: { result: { outcome: { outcome: "failed", error: "Fixture aborted" }, failure: false } } });
    await channel.ping(1000);
    expect(channel.connected()).toBe(true); expect(channel.diagnostics()).toEqual([]);
    expect(child.exitCode).toBeNull();
  } finally {
    await channel.close();
    if (child) { child.kill(); await child.exited; }
    await rm(data, { recursive: true, force: true });
  }
}, 15000);
