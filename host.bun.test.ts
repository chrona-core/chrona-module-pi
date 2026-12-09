import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readPiHostConfiguration } from "./host";
import { createPiProvider } from "../chrona-provider-kit/src/drivers/pi/adapter/pi-provider";

test("Pi loads without a kernel HTTP URL", async () => {
  const data = await mkdtemp(join(tmpdir(), "pi-host-unconfigured-"));
  const previous = process.env.CHRONA_KERNEL_URL;
  try {
    delete process.env.CHRONA_KERNEL_URL;
    const options = await readPiHostConfiguration(data);
    expect(options.command).toBe(Bun.which("pi") ?? "");
    expect(options.agentUrl).toBeUndefined();
    expect(() => createPiProvider(options)).not.toThrow();
  } finally {
    if (previous === undefined) delete process.env.CHRONA_KERNEL_URL; else process.env.CHRONA_KERNEL_URL = previous;
    await rm(data, { recursive: true, force: true });
  }
});

test("Pi startup uses its private configuration and local extension resources", async () => {
  const data = await mkdtemp(join(tmpdir(), "pi-host-"));
  try {
    await writeFile(join(data, "pi-host.json"), JSON.stringify({ agentUrl: "http://127.0.0.1:3000/api/steward-agent", command: "/configured/pi", environment: { CHRONA_UNSAFE_CARRIER: "ignored" } }));
    const options = await readPiHostConfiguration(data);
    expect(options).toMatchObject({ command: "/configured/pi", agentUrl: "http://127.0.0.1:3000/api/steward-agent", executionMode: "trusted-local" });
    expect(options.chronaExtension).toEndWith("adapter/resources/chrona-tools.mjs");
    expect(options.browserExtension).toEndWith("adapter/resources/browser-tools.mjs");
    expect(process.env.CHRONA_UNSAFE_CARRIER).not.toBe("ignored");
    await writeFile(join(data, "pi-host.json"), JSON.stringify({ command: "/configured/pi" }));
    const previous = process.env.CHRONA_KERNEL_URL;
    try {
      process.env.CHRONA_KERNEL_URL = "http://127.0.0.1:9876";
      expect((await readPiHostConfiguration(data)).agentUrl).toBeUndefined();
    } finally { if (previous === undefined) delete process.env.CHRONA_KERNEL_URL; else process.env.CHRONA_KERNEL_URL = previous; }
  } finally { await rm(data, { recursive: true, force: true }); }
});
