export const buildConfig = {
  "steps": [
    {
      "type": "bun",
      "target": "linux-x64",
      "toolchain": "1.4.5",
      "entry": "runtime.ts",
      "inputs": [
        "application.ts",
        "browser.ts",
        "bun.lock",
        "configuration.ts",
        "host.ts",
        "journal.ts",
        "operations.ts",
        "package.json",
        "patches/provider-kit-0.3.0.patch",
        "registration.ts",
        "runtime.ts",
        "schema.ts"
      ],
      "outputs": ["index.ts"]
    },
    {
      "type": "bun",
      "target": "linux-x64",
      "toolchain": "1.4.5",
      "entry": "test.ts",
      "inputs": [
        "application.ts",
        "bun.lock",
        "configuration.ts",
        "journal.ts",
        "operations.ts",
        "package.json",
        "patches/provider-kit-0.3.0.patch",
        "registration.ts",
        "schema.ts",
        "test.ts"
      ],
      "outputs": ["test.ts"]
    },
    {
      "type": "bun",
      "target": "linux-x64",
      "toolchain": "1.4.5",
      "entry": "adapter/resources/chrona-tools.ts",
      "inputs": [
        "adapter/resources/chrona-tools.ts",
        "bun.lock",
        "package.json",
        "patches/provider-kit-0.3.0.patch"
      ],
      "outputs": ["adapter/resources/chrona-tools.mjs"]
    },
    {
      "type": "bun",
      "target": "linux-x64",
      "toolchain": "1.4.5",
      "entry": "adapter/resources/browser-tools.ts",
      "inputs": [
        "adapter/resources/browser-tools.ts",
        "bun.lock",
        "package.json",
        "patches/provider-kit-0.3.0.patch"
      ],
      "outputs": ["adapter/resources/browser-tools.mjs"]
    }
  ],
  "assets": [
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
