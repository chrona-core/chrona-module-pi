import { chrona, on, onDisconnect, ModelError, type CallTarget } from "chrona";
import { createPiDriver } from "@chrona-org/provider-kit/drivers/pi";
import { createPiApplication, publicError } from "./application";
import { createBrowsers } from "./browser";
import { storage } from "chrona/storage";
import { piOptions } from "./host";

function target(value: string): CallTarget {
  if (/^(agent|runtime-callback|tool-delegation)\./.test(value)) return value as CallTarget;
  const boundary = value.indexOf("."), moduleId = chrona.dependencies[value.slice(0, boundary)];
  if (!moduleId) throw new Error("Pi application dependency unavailable");
  return { moduleId, tool: value.slice(boundary + 1) };
}
const sessions = createPiDriver();
let application: ReturnType<typeof createPiApplication> | undefined;
function instance(params: Record<string, unknown>) {
  const data = storage.resource("provider", "tree");
  return application ??= createPiApplication({ data, options: { ...piOptions(data, params), browsers: createBrowsers({ configured: process.env.CHRONA_STEWARD_BROWSER }) },
    createProvider: sessions.createProvider, call: (value, args) => chrona.call(target(value), args),
  });
}
on("register", ({ params }) => {
  const { profile, model, thinking } = params;
  return instance(params).activate({ profile, model, thinking });
});
on("tool", async event => {
  try { return { result: await instance(event.params).handle(event.id, event.args, event.caller, event.call?.id) }; }
  catch (error) { const safe = publicError(error); throw new ModelError(safe.code, safe.message); }
});
setInterval(() => void application?.refreshSettings(), 60_000).unref();
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  void Promise.resolve(application?.stop()).finally(() => sessions.close()).then(() => process.exit(0), () => process.exit(1));
}
onDisconnect(stop);
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
