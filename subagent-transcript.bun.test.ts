import { afterEach, expect, test } from "bun:test";
import { appendFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { compileModuleOutput, runtimeTranscriptSchema, type ProviderRunInput, type ProviderTranscriptItem } from "@chrona-org/provider-kit/contracts";
import { createPiApplication } from "./application";
import manifest from "../release/pi/module.json";
import { transcriptPageSchema } from "./schema";

// Source-shaped fixtures from Pi 1.8.0's json.md and session format, and
// pi-subagents 0.90.0's execution.js, workflow-child-summary.js and foreground executor.
const at = "2026-12-05T14:09:23.000Z";
const timestamp = Date.parse(at);
const kernel = { kind: "kernel" };
const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map(dir => rm(dir, { recursive: true, force: true }))); });

const text = (value: string) => [{ type: "text", text: value }];
const message = (message: object) => ({ type: "message", timestamp: at, message: { timestamp, ...message } });
const assistant = (id: string, args: Record<string, unknown>, name = "subagent") => message({
  role: "assistant", content: [{ type: "toolCall", id, name, arguments: args }], stopReason: "toolUse", provider: "fixture", model: "parent",
});
const result = (toolCallId: string, output: string, details?: object, isError = false) => ({
  toolCallId, toolName: "subagent", content: text(output), details, isError,
});
const savedResult = (toolCallId: string, output: string, details?: object, isError = false) => message({
  role: "toolResult", ...result(toolCallId, output, details, isError),
});
const update = (toolCallId: string, args: object, details: object, output: string) => ({
  type: "tool_execution_update", toolCallId, toolName: "subagent", args, partialResult: { content: text(output), details },
});
const end = (toolCallId: string, output: string, details?: object, isError = false) => {
  const { content, ...event } = result(toolCallId, output, details, isError);
  return { type: "tool_execution_end", toolCallId: event.toolCallId, toolName: event.toolName, isError, durationMs: 5000,
    result: { content, details: details ?? {} } };
};
const usage = { input: 10, output: 2, cacheRead: 0, cacheWrite: 0, cost: 0, turns: 1 };
const compactChild = (agent: string, outcome: object) => ({
  index: 0, agent, task: "[prompt redacted]", exitCode: 0, usage, model: "fixture/child", ...outcome,
});
const projections = (items: ProviderTranscriptItem[]) => items.flatMap(item => item.kind !== "text" && item.subagent ? [{ ...item.subagent, callId: item.callId, kind: item.kind }] : []);

async function setup() {
  const data = await mkdtemp("/tmp/chrona-pi-subagent-transcript-");
  directories.push(data);
  const profile = join(data, "profile"), sessionDir = join(data, "sessions");
  await mkdir(profile); await mkdir(sessionDir);
  const path = join(sessionDir, "session.jsonl");
  await writeFile(join(profile, "settings.json"), JSON.stringify({ defaultProvider: "fixture", defaultModel: "parent" }));
  const runId = "subagent-fixture-run", callbackId = crypto.randomUUID();
  let revision = "", input: ProviderRunInput | undefined;
  const done = Promise.withResolvers<{ outcome: "finished"; sessionId: string; error: null }>();
  const rawEvents: unknown[] = [];
  const app = createPiApplication({ data, options: { agentDir: profile, chronaExtension: "/fixture/bridge" },
    createProvider() { return { name: "pi", async health() { return { available: true, sandboxed: false, error: null }; },
      start(run) { input = run; return { async abort() { done.resolve({ outcome: "finished", sessionId: "fixture-session", error: null }); }, async inject() {}, done: done.promise }; },
    }; },
    async call(target, args) {
      if (target === "agent.register") revision = (args.configuration as { revision: string }).revision;
      if (target === "runtime-callback.event" && (args.event as { kind: string }).kind === "raw") rawEvents.push(args.event);
      return null;
    },
  });
  await app.activate();
  await app.handle("start", { configurationRevision: revision, operationId: runId, runId, callbacks: callbackId, lane: "foreground",
    cwd: data, sessionDir, sessionId: null, prompt: "fixture", systemPrompt: "", resources: "configured", deadline: null }, kernel);
  return {
    async append(...records: object[]) { await appendFile(path, records.map(record => JSON.stringify(record)).join("\n") + "\n"); },
    async raw(value: Record<string, unknown>) { await input!.events!.raw!(value); }, rawEvents,
    async tail(limit = 30, liveRunId: string | null = runId) { return runtimeTranscriptSchema.parse(await app.handle("transcript", { sessionDir, limit, runId: liveRunId ?? undefined }, kernel)); },
    async page(limit = 30, cursor?: string) { return transcriptPageSchema.parse(await app.handle("transcript", { sessionDir, limit, cursor, page: true }, kernel)); },
    async close() { done.resolve({ outcome: "finished", sessionId: "fixture-session", error: null }); await app.stop(); },
  };
}

test("[PI-025] Pi RPC progress and saved tool results project a single subagent with bounded trace and stable callId", async () => {
  const f = await setup();
  try {
    const callId = "call_research", args = { agent: "researcher", task: "核对🙂" + "📖".repeat(550), async: false };
    await f.append(assistant(callId, args));
    expect(projections(await f.tail())[0]).toMatchObject({ id: callId, callId, kind: "tool", title: "researcher", status: "queued", depth: 1, execution: "provider", runtimeLabel: "Pi" });
    await f.raw({ type: "tool_execution_start", toolCallId: callId, toolName: "subagent", args });
    expect(projections(await f.tail())[0]?.status).toBe("running");
    expect(projections(await f.tail(30, "other-run"))[0]?.status).toBe("queued");
    const progress = { index: 0, agent: "researcher", task: "[prompt redacted]", status: "running", model: "fixture/child",
      progressText: "Checking sources", toolCount: 45, tokens: 24, durationMs: 1200, recentOutput: [],
      recentTools: Array.from({ length: 32 }, (_, i) => ({ tool: "read", args: `${i}: api_key=fixture-only-secret ` + "📖".repeat(130), endMs: timestamp + i })),
    };
    const partial = update(callId, args, { mode: "single", runId: "extension-run-id", results: [compactChild("researcher", { progress })], progress: [progress] }, "(running...)");
    await f.raw(partial);
    const live = projections(await f.tail())[0]!;
    expect(live).toMatchObject({ id: callId, status: "running", summary: "Checking sources", stepCount: 45, model: "fixture/child" });
    expect(live.prompt!.length).toBeLessThanOrEqual(1000);
    expect(live.steps).toHaveLength(30);
    const firstStep = live.steps![0]!;
    expect(firstStep.argsSummary!.length).toBeLessThanOrEqual(240);
    expect(firstStep.argsSummary).toStartWith("2: credential=[Redacted]");
    expect(firstStep).toMatchObject({ kind: "tool", tool: "read" });
    expect(JSON.stringify(live)).not.toContain("fixture-only-secret");
    expect(f.rawEvents).toContainEqual({ kind: "raw", value: partial });
    const { progressText: _progressText, ...outputProgress } = progress;
    await f.raw(update(callId, args, { mode: "single", results: [], progress: [{ ...outputProgress, recentOutput: ["First line", "Found a source"] }] }, "(running...)"));
    expect(projections(await f.tail())[0]).toMatchObject({ status: "running", summary: "Found a source" });
    const final = { mode: "single", asyncId: null, runId: "extension-run-id", results: [compactChild("researcher", { finalOutput: "Sources checked",
      toolCalls: [{ text: "read notes.md", expandedText: "read private/notes.md" }], sessionFile: "/private/child.jsonl" })] };
    await f.raw(end(callId, "Sources checked", final));
    expect(projections(await f.tail())[0]).toMatchObject({ status: "completed", id: callId });
    await f.append(savedResult(callId, "Sources checked", final));
    const saved = projections(await f.tail(30, null)).find(item => item.kind === "result")!;
    expect(saved).toMatchObject({ id: callId, callId, status: "completed", endedAt: at, summary: "Sources checked", steps: [{ kind: "tool", text: "read notes.md" }] });
    expect(saved).not.toHaveProperty("runId");
    expect(JSON.stringify(saved)).not.toContain("/private/");
  } finally { await f.close(); }
});

test("[PI-025] background completion updates the original card in live and saved transcripts", async () => {
  const f = await setup();
  try {
    const args = { agent: "reviewer", task: "Review" };
    const payload = { mode: "single", results: [compactChild("reviewer", {})] };
    const raw = "Run fan-out: 2/8 used, 6 remaining\n**Answer**\n\nMission: improve the tests\n…\nFull output: /tmp/output.md (1 KB, 5 lines). Read it if needed.\nMission: mission-123 (running)";
    await f.append(assistant("foreground", args), savedResult("foreground", raw, payload),
      assistant("background", { ...args, async: true }));
    const launch = { mode: "single", results: [], asyncId: "queued-id" };
    const receipt = "Run fan-out: 1/8 used, 7 remaining\nAsync: reviewer [queued-id]";
    await f.raw(end("background", receipt, launch));
    expect(projections(await f.tail()).find(item => item.callId === "background")).toMatchObject({ id: "queued-id", status: "running", prompt: "Review" });
    await f.append(savedResult("background", receipt, launch),
      assistant("workflow", { workflow: true, async: true }), savedResult("workflow", "Async workflow [flow-id]", { mode: "workflow", results: [], asyncId: "flow-id" }));
    const before = await f.tail(30, null);
    expect(projections(before).find(item => item.callId === "background" && item.kind === "result")).toMatchObject({ id: "queued-id", status: "running", startedAt: at });
    expect(projections(before).find(item => item.callId === "workflow" && item.kind === "result")).toMatchObject({ id: "flow-id", title: "Workflow", status: "running" });
    await f.append(message({ role: "assistant", content: text("Parent output") }), {
      type: "custom_message", customType: "subagent-notify", timestamp: at, display: false,
      details: { runs: [{ agent: "reviewer", runId: "queued-id", status: "completed" }, { agent: "workflow", runId: "flow-id", status: "failed" }] },
      content: "Background tasks completed (2): **reviewer**, **workflow**\n\n1. reviewer\nFindings ready\nRetention-managed async directory: /private/run\n\n2. workflow\nError: Child failed\n\nParent action: report results.",
    });
    const history = await f.tail(30, null);
    expect(projections(history).find(item => item.callId === "background" && item.kind === "result")).toMatchObject({ id: "queued-id", status: "completed", summary: "Findings ready", prompt: "Review", endedAt: at });
    expect(projections(history).find(item => item.callId === "flow-id")).toMatchObject({ status: "failed", title: "Workflow", error: "Child failed", endedAt: at });
    expect(JSON.stringify(projections(history))).not.toContain("/private/");
    expect(projections((await f.page()).items).find(item => item.callId === "queued-id")).toMatchObject({ status: "completed", prompt: "Review" });
    expect(projections(history).filter(item => item.kind === "result" && item.callId === "foreground")).toMatchObject([
      { callId: "foreground", status: "completed", summary: "**Answer**\n\nMission: improve the tests\n…" },
    ]);
    expect(history.find(item => item.kind === "result" && item.callId === "foreground")).toMatchObject({ text: raw });
  } finally { await f.close(); }
});

test("[SDK-070] ordinary Pi tool output updates the active call before the result", async () => {
  const f = await setup();
  try {
    const callId = "call_bash", toolName = "bash";
    await f.append(assistant(callId, { command: "fixture" }, toolName));
    const partial = (output: string) => f.raw({ type: "tool_execution_update", toolCallId: callId, toolName, partialResult: { content: text(output) } });
    await partial("First chunk");
    expect((await f.tail())[0]).toMatchObject({ kind: "tool", callId, output: "First chunk" });
    await partial("First chunk\nSecond chunk");
    expect((await f.tail())[0]).toMatchObject({ output: "First chunk\nSecond chunk" });
    expect((await f.page()).items[0]).not.toHaveProperty("output");
    await f.raw({ type: "tool_execution_end", toolCallId: callId, toolName });
    expect((await f.tail())[0]).not.toHaveProperty("output");
  } finally { await f.close(); }
});

test("[PI-025] canonical Pi tool failure without details retains its error, and management calls stay ordinary", async () => {
  const f = await setup();
  try {
    const args = { agent: "reviewer", task: "Review", async: false };
    await f.append(assistant("call_failed", args), assistant("call_list", { action: "list", agent: "reviewer" }), assistant("call_other", args, "task"));
    await f.raw({ type: "tool_execution_start", toolCallId: "call_failed", toolName: "subagent", args });
    await f.raw(end("call_failed", "Child model unavailable", undefined, true));
    expect(projections(await f.tail())).toMatchObject([{ id: "call_failed", status: "failed", error: "Child model unavailable" }]);
    await f.append(savedResult("call_failed", "Child model unavailable", {}, true));
    expect(projections(await f.tail(30, null))).toMatchObject([
      { id: "call_failed", kind: "tool", status: "failed" },
      { id: "call_failed", kind: "result", status: "failed", error: "Child model unavailable", endedAt: at },
    ]);
  } finally { await f.close(); }
});

test("[PI-025] pi-subagents workflowChildren matches parallel RPC progress and saved results by child key", async () => {
  const f = await setup();
  try {
    const batchId = "call_parallel", args = { workflow: true, async: false };
    const workflow = (children: object[], results: object[] = [], finished = false) => ({
      mode: "workflow", runId: "workflow-run", results, workflow: { trace: [], emits: [], console: [] },
      workflowChildren: { version: 1, parentToolCallId: batchId, workflowRunId: "workflow-run", inventoryComplete: finished,
        workflowState: finished ? "completed" : "running", children },
    });
    await f.append(...Array.from({ length: 4 }, (_, i) => message({ role: "assistant", content: text(`Earlier ${i}`) })), assistant(batchId, args));
    await f.raw({ type: "tool_execution_start", toolCallId: batchId, toolName: "subagent", args });
    await f.raw(update(batchId, args, workflow([
      { childId: "find-sources", agent: "scout", state: "running" },
      { childId: "review-notes", agent: "reviewer", state: "running" },
    ]), "Workflow running."));
    await f.raw(update(batchId, args, workflow([
      { childId: "review-notes", agent: "reviewer", state: "running", activity: { toolCount: 3, currentTool: "read" } },
      { childId: "find-sources", agent: "scout", state: "completed" },
    ]), "Workflow running."));
    const live = projections(await f.tail(4));
    expect(live).toMatchObject([
      { batchId, title: "scout", status: "completed" },
      { batchId, title: "reviewer", status: "running", stepCount: 3, summary: "read" },
    ]);
    expect(live[1]).not.toHaveProperty("steps");
    expect(new Set(live.map(child => child.callId)).size).toBe(2);
    expect(live.every(child => child.callId === child.id)).toBe(true);
    const final = { asyncId: null, ...workflow([
      { childId: "review-notes", runId: "extension-reviewer", agent: "reviewer", state: "failed" },
      { childId: "find-sources", runId: "extension-scout", agent: "scout", state: "completed" },
    ], [compactChild("reviewer", { workflowKey: "review-notes", exitCode: 1, error: "Child error" }),
      compactChild("scout", { workflowKey: "find-sources", finalOutput: "Sources found" })], true) };
    await f.raw(end(batchId, "Workflow finished", final));
    expect(projections(await f.tail(4))).toEqual(expect.arrayContaining([expect.objectContaining({ status: "completed", summary: "Sources found" })]));
    await f.append(savedResult(batchId, "Workflow finished", final));
    const page = await f.page(12);
    const saved = projections(page.items).filter(item => item.kind === "result");
    expect(saved).toMatchObject([
      { batchId, callId: live[1]!.callId, status: "failed", error: "Child error" },
      { batchId, callId: live[0]!.callId, status: "completed", summary: "Sources found" },
    ]);
    expect(projections(page.items).filter(item => item.kind === "tool").map(item => item.callId)).toEqual(saved.map(item => item.callId));
    expect(projections(await f.tail(4, null))).toHaveLength(4);
    let cursor: string | undefined;
    const oneAtATime: ProviderTranscriptItem[] = [];
    do {
      const page = await f.page(1, cursor);
      oneAtATime.push(...page.items);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(oneAtATime.at(-1)).toMatchObject({ kind: "result", callId: batchId, text: "Workflow finished" });
  } finally { await f.close(); }
});

test("[PI-025] transcript manifest fits the router budget and runtime still validates the shared projection", () => {
  const output = manifest.tools.find(tool => tool.name === "transcript")!.output!;
  const manifestOutput = compileModuleOutput(output);
  const row = { kind: "tool", tool: "subagent", args: "{}", at, subagent: {
    version: 1, id: "call_fixture", title: "reviewer", status: "running", runtimeLabel: "Pi", execution: "provider", depth: 1,
  } };
  expect(JSON.stringify(output).length).toBeLessThanOrEqual(8000);
  const page = { items: [row], nextCursor: null, gaps: [] };
  expect(manifestOutput.parse([row])).toEqual([row]);
  expect(manifestOutput.parse(page)).toEqual(page);
  expect(manifestOutput.safeParse([{ ...row, args: {} }]).success).toBe(false);
  expect(runtimeTranscriptSchema.safeParse([row]).success).toBe(true);
  expect(runtimeTranscriptSchema.safeParse([{ ...row, subagent: { ...row.subagent, depth: 3 } }]).success).toBe(false);
});
