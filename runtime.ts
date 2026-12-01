import { chrona, on, onDisconnect, ModelError, type CallTarget } from "chrona";
import { createPiDriver } from "../chrona-provider-kit/src/drivers/pi";
import { createPiApplication, publicError } from "./application";
import { createBrowsers } from "./browser";
import { readPiHostConfiguration } from "./host";

const options = await readPiHostConfiguration(chrona.paths.data);
function target(value: string): CallTarget {
  if (/^(agent|runtime-callback|tool-delegation)\./.test(value)) return value as CallTarget;
  const boundary = value.indexOf("."), moduleId = chrona.dependencies[value.slice(0, boundary)];
  if (!moduleId) throw new Error("Pi application dependency unavailable");
  return { moduleId, tool: value.slice(boundary + 1) };
}
const sessions = createPiDriver();
const application = createPiApplication({ data: chrona.paths.data, options: { ...options, browsers: createBrowsers({ configured: process.env.CHRONA_STEWARD_BROWSER }) },
  createProvider: sessions.createProvider, call: (value, args) => chrona.call(target(value), args),
});
on("activated", () => application.activate());
on("tool", async event => {
  try { return { result: await application.handle(event.id, event.args, event.caller, event.call?.id) }; }
  catch (error) { const safe = publicError(error); throw new ModelError(safe.code, safe.message); }
});
setInterval(() => void application.refreshSettings(), 60_000).unref();
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  void application.stop().finally(() => sessions.close()).then(() => process.exit(0), () => process.exit(1));
}
onDisconnect(stop);
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
