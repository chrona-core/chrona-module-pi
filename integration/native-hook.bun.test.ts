import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { ProviderRunInput } from "@chrona-org/provider-kit/contracts";
import { createPiSessions, readPiLiveTools } from "@chrona-org/provider-kit/drivers/pi/adapter/pi-provider";

const pi = process.env.CHRONA_TEST_NATIVE_PI;

test.skipIf(!pi)("[PI-018] native Pi streams tool arguments, applies Run context to model requests and preserves prompts, history and commands", async () => {
  const root = await mkdtemp(join(tmpdir(), "chrona-pi-hook-"));
  const cwd = join(root, "work"), agentDir = join(root, "profile"), sessionDir = join(root, "sessions");
  const requests: unknown[] = [];
  const more = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>();
  const model = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(request) {
    requests.push(await request.json());
    const chunk = (delta: Record<string, unknown>, finish_reason: string | null = null) =>
      `data: ${JSON.stringify({ id: "fixture", object: "chat.completion.chunk", model: "fixture", created: 1,
        choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
    if (requests.length === 3) {
      return new Response(new ReadableStream({ async start(controller) {
        const send = (args: string, first = false) => controller.enqueue(new TextEncoder().encode(chunk({
          ...(first && { role: 'assistant' }), tool_calls: [{ index: 0, ...(first && { id: 'native-call', type: 'function' }),
            function: { ...(first && { name: 'codemode' }), arguments: args } }],
        })));
        send('{"code":"const data = ', true);
        await more.promise;
        send('await tools.read(');
        await finish.promise;
        controller.enqueue(new TextEncoder().encode(chunk({}, 'stop') + 'data: [DONE]\n\n'));
        controller.close();
      } }), { headers: { 'Content-Type': 'text/event-stream' } });
    }
    return new Response(chunk({ role: "assistant", content: "Fixture reply" }) + chunk({}, "stop") + "data: [DONE]\n\n",
      { headers: { "Content-Type": "text/event-stream" } });
  } });
  const sessions = createPiSessions();
  try {
    await Promise.all([mkdir(cwd), mkdir(agentDir)]);
    await writeFile(join(agentDir, "models.json"), JSON.stringify({ providers: { fixture: { api: "openai-completions",
      baseUrl: `${model.url.origin}/v1`, apiKey: "local-fixture", models: [{ id: "fixture", input: ["text", "image"] }] } } }));
    const command = join(root, "command.mjs");
    await writeFile(command, `import { writeFileSync } from 'node:fs';
export default pi => pi.registerCommand('chrona-fixture', { handler: args => writeFileSync(${JSON.stringify(join(cwd, "args.txt"))}, args) });\n`);
    const provider = sessions.createProvider({ command: pi!, expectedVersion: Bun.spawnSync([pi!, "--version"]).stdout.toString().trim(), agentDir, model: "fixture/fixture", thinking: "off",
      chronaExtension: join(import.meta.dir, "../../release/pi/adapter/resources/chrona-tools.mjs"), webExtension: command });
    const base: ProviderRunInput = { runId: "model-first", token: "fixture-run", cwd, sessionDir, sessionId: null,
      lane: "foreground", systemPrompt: "Fixture base instructions", resources: "configured", deadline: null, prompt: "  first message  \n" };
    let calls = 0;
    const first = await provider.start({ ...base, beforeAgentStart: async () => {
      calls++; return [{ system: "QQ role fixture marker", reference: "Reference fixture marker" }];
    } }).done;
    expect(first).toMatchObject({ outcome: "finished", error: null });
    expect(calls).toBe(1);
    expect(JSON.stringify(requests[0])).toContain("QQ role fixture marker");
    expect(JSON.stringify(requests[0])).toContain("Reference fixture marker");
    expect((requests[0] as { messages: unknown[] }).messages).toContainEqual({ role: "user", content: [{ type: "text", text: base.prompt }] });
    const image = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGNomLAAiBggFAAuzgbBPIwuuwAAAABJRU5ErkJggg==";
    const second = await provider.start({ ...base, runId: "model-second", sessionId: first.sessionId, prompt: "",
      images: [{ mime: "image/png", base64: image }], beforeAgentStart: async () => [] }).done;
    expect(second).toMatchObject({ outcome: "finished", sessionId: first.sessionId });
    const secondMessages = (requests[1] as { messages: unknown[] }).messages;
    expect(JSON.stringify(secondMessages.at(-1)).includes("data:image/")).toBe(true);
    expect(JSON.stringify(requests[1])).not.toContain("fixture marker");
    const transcript = (await Promise.all((await readdir(sessionDir)).filter(path => path.endsWith(".jsonl"))
      .map(path => readFile(join(sessionDir, path), "utf8")))).join("\n");
    expect(transcript).not.toContain("fixture marker");
    let commandTriggeredHook = false;
    const handled = await provider.start({ ...base, runId: "native-command", sessionId: first.sessionId, prompt: "/chrona-fixture two  words",
      beforeAgentStart: async () => { commandTriggeredHook = true; return []; } }).done;
    expect(handled.outcome).toBe("finished");
    expect(await readFile(join(cwd, "args.txt"), "utf8")).toBe("two  words");
    expect(commandTriggeredHook).toBe(false);
    expect(requests).toHaveLength(2);
    const input = { ...base, runId: 'native-draft', sessionId: first.sessionId, prompt: 'preview' };
    const handle = provider.start(input);
    const preview = async (length: number) => {
      for (let i = 0; i < 200; i++) {
        const call = readPiLiveTools(input)[0];
        if ((call?.argumentChars ?? 0) >= length) return call;
        await Bun.sleep(25);
      }
      throw Error('No native Pi argument update');
    };
    try {
      const initial = await preview(1);
      expect(initial).toMatchObject({ tool: 'codemode', toolPhase: 'generating', callId: 'native-call' });
      more.resolve();
      const next = await preview(initial!.argumentChars! + 1);
      expect(initial!.args).toContain('const data');
      expect(next!.args).toContain('await tools.read');
    } finally { more.resolve(); finish.resolve(); await handle.done; }
  } finally {
    await sessions.close();
    model.stop(true);
    await rm(root, { recursive: true, force: true });
  }
}, 30000);
