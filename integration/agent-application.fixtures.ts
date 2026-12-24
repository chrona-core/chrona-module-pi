import { mkdtemp, mkdir, writeFile, rm, cp } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { createModulePackages } from "../../Chrona/packages/host/src/packages/module-packages";
import { testDb } from "../../Chrona/packages/kernel/src/__testing__/test-db";
import { createScriptSandbox } from "../../Chrona/packages/host/src/runtime/script-sandbox";
import { moduleContext } from "../../Chrona/packages/kernel/src/modules/module-context";
import { buildGeneration } from "../../Chrona/packages/kernel/src/modules/generation-store";
import { activateGeneration } from "../../Chrona/packages/kernel/src/modules/module-generation";
import { snapshotModuleMaterial, storeVersionMaterial } from "../../Chrona/packages/kernel/src/modules/module-artifacts";
import { moduleSupervisor } from "../../Chrona/packages/kernel/src/modules/module-supervisor";
import { registerSystemModules } from "../../Chrona/packages/kernel/src/system/system-modules";
import { registerLocalRuntime } from "../../Chrona/packages/kernel/src/execution/local-runtime";
import { resolveExternalRelease } from "../../Chrona/packages/kernel/src/modules/module-release";
import type { Prisma } from "@chrona/db";
import type { StewardPorts } from "../../Chrona/packages/kernel/src/ports";
import "../../Chrona/packages/kernel/src/modules/module-effects";

export async function agentFixture() {
  const root = await mkdtemp("/tmp/chrona-agent-app-"), dataDir = join(root, "data"), resources = join(root, "external");
  let cleanup = () => rm(root, { recursive: true, force: true });
  try {
  await mkdir(dataDir); await mkdir(resources);
  await cp(resolve(import.meta.dir, "../../release/pi"), join(resources, "pi"), { recursive: true });
  await storeVersionMaterial(join(dataDir, "platform"), await snapshotModuleMaterial(resources, "pi", { verifyTree: true }));
  const cwd = join(root, "work"), profile = join(root, "profile"); await mkdir(cwd); await mkdir(profile, { mode: 0o700 });
  const command = join(root, "pi");
  await writeFile(command, `#!${process.execPath}\nimport {writeFileSync,appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
if(process.argv.includes('--version')){console.log('1.5.0');process.exit(0)}
if(process.argv.includes('--no-session')&&process.argv.includes('--mode')&&process.argv[process.argv.indexOf('--mode')+1]==='rpc'){
  const model={provider:'fixture',id:'reasoning',name:'Fixture reasoning'};
  const replies={get_available_models:{models:[model]},get_state:{model,thinkingLevel:'low'},set_model:model,get_available_thinking_levels:{levels:['low','high']}};
  const {createInterface}=await import('node:readline');
  for await(const line of createInterface({input:process.stdin})){
    const {id,type}=JSON.parse(line);
    console.log(JSON.stringify({type:'response',id,command:type,success:true,data:replies[type]}));
  }
}else if(process.argv.includes('--no-session')){
  for await (const chunk of process.stdin) {};
  appendFileSync(new URL('./completions.jsonl',import.meta.url),JSON.stringify({pid:process.pid})+'\\n');
  const args=process.argv.slice(2), hooks=new Map();
  const extension=await import(pathToFileURL(args[args.indexOf('-e')+1]).href);
  extension.default({on:(name,handler)=>hooks.set(name,handler)});
  const model=args[args.indexOf('--model')+1], separator=model.indexOf('/');
  const provider=separator<0?'fake':model.slice(0,separator), id=separator<0?model:model.slice(separator+1);
  // The real generated token-limit hook bounds the final payload and writes its confirmation.
  hooks.get('before_provider_request')({payload:{max_completion_tokens:65536}},{model:{provider,id,api:'openai-completions'}});
  console.log(JSON.stringify({type:'message_end',message:{role:'assistant',provider,model:id,stopReason:'stop',content:[{type:'text',text:'fixture completion'}],usage:{input:3,output:4}}}));
}else{
if (process.env.CHRONA_TOOL_CHANNEL) {
  const args = process.argv.slice(2), tools = [];
  const bridge = await import(pathToFileURL(args[args.indexOf('-e')+1]).href);
  await bridge.default({ on() {}, registerTool: tool => tools.push(tool) });
  writeFileSync('tool-definitions.json', JSON.stringify(tools));
  if (tools.length === 1 && tools[0].name === 'm_modules_list') {
    const result = await tools[0].execute('fake-pi-list', {});
    writeFileSync('tool-result.json', result.content[0].text);
  }
}
let streaming=false,buffer='';
const emit=x=>console.log(JSON.stringify(x));
process.stdin.setEncoding('utf8');process.stdin.on('data',chunk=>{buffer+=chunk;let n;while((n=buffer.indexOf('\\n'))>=0){const c=JSON.parse(buffer.slice(0,n));buffer=buffer.slice(n+1);appendFileSync('commands.jsonl',JSON.stringify(c)+'\\n');const data=c.type==='get_state'?{sessionId:'fixture-session',isStreaming:streaming,isCompacting:false,pendingMessageCount:0}:c.type==='get_commands'?{commands:[]}:c.type==='get_session_stats'?{contextUsage:{contextWindow:100000,tokens:101}}:c.type==='future_backend_feature'?{value:c.value,nested:c.nested}:{};emit({type:'response',id:c.id,command:c.type,success:true,data,...(c.type==='future_backend_feature'?{backendField:{retained:true}}:{})});if(c.type==='future_backend_feature')emit({type:'future_notice',nested:c.nested});if(c.type==='prompt'){streaming=true;writeFileSync('started','yes');writeFileSync('pi.pid',String(process.pid));emit({type:'agent_start'});if(c.message?.includes('stream-fixture'))emit({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'Visible partial reply'}});if(c.message?.includes('arguments-fixture')){
  emit({type:'message_update',assistantMessageEvent:{type:'toolcall_start',contentIndex:1,id:'draft-call',toolName:'read'}});
  emit({type:'message_update',assistantMessageEvent:{type:'toolcall_delta',contentIndex:1,delta:'{"path":"sample.ts'}});
}else emit({type:'tool_execution_start',toolCallId:'fixture',toolName:'read'});if(c.message?.includes('acceptance-question'))emit({type:'extension_ui_request',id:'backend-question',method:'confirm',title:'Continue?',message:'Offline question',timeout:30000});}if(c.type==='abort'){streaming=false;emit({type:'agent_end'});emit({type:'agent_settled'});process.exit(0);}}});
process.stdin.on('end',()=>process.exit(0));}
`, { mode: 0o755 });
  const db = testDb({ injectedAgent: false }), workspace = await db.workspace.create({ data: { name: "agent-app" } });
  const databases = await db.$queryRawUnsafe<{ name: string; file: string }[]>("PRAGMA database_list");
  const database = databases.find(item => item.name === "main")!.file;
  const sdk = resolve(import.meta.dir, "../../Chrona/packages/app-sdk");
  const sandbox = createScriptSandbox({ executionMode: "trusted-local", dataDir, moduleSdk: sdk });
  const packages = createModulePackages({ dataDir });
  const ports: StewardPorts = { db, dataDir, publicUrl: null, now: () => new Date(), moduleExternalResources: resources, moduleSdk: sdk,
    packages, sandbox: { ...sandbox.health, ...sandbox } };
  cleanup = async () => {
    try { await moduleSupervisor(ports).stop(); }
    finally { await db.$disconnect(); await rm(root, { recursive: true, force: true }); await rm(dirname(database), { recursive: true, force: true }); }
  };
  registerSystemModules(); registerLocalRuntime();
  const release = await resolveExternalRelease(ports, "pi");
  await mkdir(join(dataDir, "platform/store"), { recursive: true });
  const checkout = join(dataDir, "platform/store", release.hash);
  await cp(join(resources, "pi"), checkout, { recursive: true });
  const module = await db.module.create({ data: { workspaceId: workspace.id, name: "pi", status: "paused", dataSchema: release.manifest.data.schema } });
  await db.moduleVersion.create({ data: { moduleId: module.id, hash: release.hash, source: "external", manifest: release.manifest, status: "approved", intent: {}, report: {} } });
  const context = moduleContext(ports, workspace.id);
  const supervisor = moduleSupervisor(ports);
  const registrationState = () => supervisor.registration(module.id, release.hash);
  async function waitForRegistration(before: ReturnType<typeof registrationState>) {
    for (let i = 0; i < 150; i++) {
      const current = registrationState();
      if (current.state === "ready" && current.at !== before.at) {
        return db.agentProvider.findFirstOrThrow({ where: { workspaceId: workspace.id, id: "pi", moduleId: module.id, hash: release.hash } });
      }
      await Bun.sleep(20);
    }
    throw new Error(`Pi did not register after generation activation: ${JSON.stringify(registrationState())}`);
  }
  async function selectSettings(overrides: Record<string, string> = {}, kernel = {}) {
    const settings = { command, profile, expectedVersion: "1.5.0", workspaceRoot: join(dataDir, "sessions"), ...overrides };
    const rows = await db.module.findMany({ where: { workspaceId: workspace.id, activeHash: { not: null } } });
    const lock = Object.fromEntries(rows.map(item => [item.name, item.activeHash!]));
    lock.pi = release.hash;
    const managed = Object.fromEntries(Object.keys(lock).map(name => [name, "modules/" + name + ".ts"]));
    const sources = Object.fromEntries(Object.entries(managed).map(([name, path]) => [path,
      "export const moduleConfig = " + JSON.stringify(name === "pi" ? { settings } : {}) + ";"]));
    sources["chrona.config.ts"] = "export const systemConfig = {modules:managedModules(),kernel:" + JSON.stringify(kernel) + "};";
    const target = await buildGeneration(context, { sources, managed }, lock);
    const before = registrationState();
    if (before.state === "ready") await supervisor.stop();
    await activateGeneration(context, target.id);
    await supervisor.start();
    return waitForRegistration(before);
  }
  const registration = await selectSettings();
  module.activeHash = release.hash;
  // The other release modules are outside this focused fixture.
  for (const name of ["web", "mcp", "files", "notify"]) await db.module.create({ data: { workspaceId: workspace.id, name, status: "paused" } });
  const until = new Date(Date.now() + 60000), token = "private-agent-run-token";
  const owner = await db.agentContext.create({ data: { workspaceId: workspace.id, ownerId: "owner", moduleId: module.id, hash: release.hash } });
  await db.run.create({ data: { id: "agent-run", workspaceId: workspace.id, sessionId: owner.id, lane: "foreground", trigger: "message", status: "running", provider: "pi", tokenHash: createHash("sha256").update(token).digest("hex"), cwd, prompt: "", deadlineAt: until, leaseUntil: until } });
  const { id: providerId, moduleId, hash, revision, declaration } = registration;
  await db.agentRunProvider.create({ data: { runId: "agent-run", providerId, moduleId, hash, revision, declaration: declaration as Prisma.InputJsonValue, providerOptions: {}, kind: "conversation" } });
  return { root, ports, module, registration, selectSettings, registrationState, waitForRegistration, workspaceId: workspace.id, input: { runId: "agent-run", token, lane: "foreground" as const, cwd, sessionDir: join(cwd, ".sessions"), sessionId: null, prompt: "private-agent-prompt", systemPrompt: "", resources: "minimal" as const, deadline: until }, close: cleanup };
  } catch (error) { await cleanup(); throw error; }
}
