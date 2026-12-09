// adapter/resources/browser-tools.ts
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
var LOOPBACK = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?(\/|$)/;
var size = (value, fallback) => Number.isInteger(value) && value >= 200 && value <= 4000 ? value : fallback;
function capture(browser, args, signal) {
  return new Promise((resolveCapture, reject) => {
    const child = spawn(browser, args, { stdio: ["ignore", "ignore", "pipe"], shell: false, signal });
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), 60000);
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk.toString("utf8")).slice(-2000);
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      if (code === 0)
        resolveCapture(stderr);
      else
        reject(new Error(`Browser exited with ${code}: ${stderr}`));
    });
  });
}
function browser_tools_default(pi) {
  const browser = process.env.CHRONA_BROWSER ?? "";
  if (!browser)
    return;
  let count = 0;
  pi.registerTool({
    name: "browser_screenshot",
    label: "browser_screenshot",
    description: "Screenshot a page served on this machine (http://127.0.0.1:<port>/..., e.g. a module preview) at a viewport size, after its scripts ran. Returns the image and saves it under screenshots/ in the working directory. Check pages at 1440x900, 1024x768 and 390x844.",
    parameters: { type: "object", properties: {
      url: { type: "string", description: "http://127.0.0.1:<port>/path or http://localhost:<port>/path" },
      width: { type: "integer", minimum: 200, maximum: 4000, description: "Viewport width in CSS pixels (default 1440)" },
      height: { type: "integer", minimum: 200, maximum: 4000, description: "Viewport height in CSS pixels (default 900)" }
    }, required: ["url"], additionalProperties: false },
    async execute(_id, raw, signal) {
      const params = raw;
      if (typeof params.url !== "string" || !LOOPBACK.test(params.url))
        throw new Error("Only pages on this machine: http://127.0.0.1:<port>/... or http://localhost:<port>/...");
      const width = size(params.width, 1440), height = size(params.height, 900);
      await mkdir("screenshots", { recursive: true });
      const file = join("screenshots", `${String(++count).padStart(3, "0")}-${width}x${height}.png`);
      const profile = await mkdtemp(join(tmpdir(), "chrona-browser-"));
      try {
        await capture(browser, [
          "--headless=new",
          "--disable-gpu",
          "--hide-scrollbars",
          "--no-first-run",
          "--no-default-browser-check",
          `--user-data-dir=${profile}`,
          `--window-size=${width},${height}`,
          "--virtual-time-budget=8000",
          `--screenshot=${join(process.cwd(), file)}`,
          params.url
        ], signal);
        const data = (await readFile(file)).toString("base64");
        return { content: [{ type: "text", text: `Saved ${file} (${width}x${height}) of ${params.url}` }, { type: "image", data, mimeType: "image/png" }], details: undefined };
      } finally {
        await rm(profile, { recursive: true, force: true });
      }
    }
  });
}
export {
  browser_tools_default as default
};
