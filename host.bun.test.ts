import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { piOptions } from "./host";
import { createPiProvider } from "@chrona-org/provider-kit/drivers/pi/adapter/pi-provider";

test("Pi loads without a kernel HTTP URL", async () => {
  const data = await mkdtemp(join(tmpdir(), "pi-host-unconfigured-"));
  const previous = process.env.CHRONA_KERNEL_URL;
  try {
    delete process.env.CHRONA_KERNEL_URL;
    const options = piOptions(data, {});
    expect(options.command).toBe(Bun.which("pi") ?? "");
    expect(options.agentUrl).toBeUndefined();
    expect(() => createPiProvider(options)).not.toThrow();
  } finally {
    if (previous === undefined) delete process.env.CHRONA_KERNEL_URL; else process.env.CHRONA_KERNEL_URL = previous;
    await rm(data, { recursive: true, force: true });
  }
});

test("Pi startup uses the selected command and bundled extensions", () => {
  const options = piOptions("/data", { command: "/configured/pi" });
  expect(options).toMatchObject({ command: "/configured/pi", executionMode: "trusted-local" });
  expect(options.chronaExtension).toEndWith("adapter/resources/chrona-tools.mjs");
  expect(options.browserExtension).toEndWith("adapter/resources/browser-tools.mjs");
  expect(() => piOptions("/data", { command: "./pi" })).toThrow("absolute");
});
