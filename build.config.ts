const bunStep = { type: "bun", target: "linux-x64", toolchain: "1.4.5" };
const dependencies = ["bun.lock", "package.json", "patches/provider-kit-0.3.0.patch"];

export const buildConfig = {
  steps: [
    {
      ...bunStep,
      entry: "runtime.ts",
      inputs: [...dependencies, "application.ts", "browser.ts", "configuration.ts", "host.ts", "registration.ts", "runtime.ts", "schema.ts"],
      outputs: ["index.ts"],
    },
    {
      ...bunStep,
      entry: "test.ts",
      inputs: [...dependencies, "registration.ts", "test.ts"],
      outputs: ["test.ts"],
    },
    {
      ...bunStep,
      entry: "adapter/resources/chrona-tools.ts",
      inputs: [...dependencies, "adapter/resources/chrona-tools.ts"],
      outputs: ["adapter/resources/chrona-tools.mjs"],
    },
    {
      ...bunStep,
      entry: "adapter/resources/browser-tools.ts",
      inputs: [...dependencies, "adapter/resources/browser-tools.ts"],
      outputs: ["adapter/resources/browser-tools.mjs"],
    },
  ],
  assets: [
    {
      "path": "LICENSE",
      "sha256": "ec698798d97e2fdf85077e23eca23ec4ab31f3c205d7d84ffb8b686a4b4069e7"
    },
    {
      "path": "THIRD-PARTY-NOTICES.txt",
      "sha256": "47232c1d90ae5e192320cc3ff7bd15769f19ea582bfbf0e900edc2ac66490b1c"
    }
  ]
};
