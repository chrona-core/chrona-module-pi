# Pi Provider

`pi` is an independently maintained Chrona app. On activation, it registers with `agent.register` and adds the Pi Settings page through Web's `page-set`. Execution tools are visible only to the kernel. Configuration and local model options are visible to the owner, whose access is verified by the standard app router.

The app owns `createPiProvider`, process operation receipts, stop coordination, and Pi configuration selection. The kernel owns Run admission, budgets, capabilities, Provider identity binding, and callback authorization. The `adapter/` directory implements Pi's process protocol. Pi uses standard app admission and runs without a Pi import in the kernel.

## Build and verification

Run from the repository root with an npm-compatible registry serving the locked `@chrona` and `@chrona-org` packages. Supply the installed Chrona SDK declarations under `.chrona/chrona/` for type checking. Author supplies these declarations in an exported workspace.

```sh
bun install --frozen-lockfile
bun run typecheck
bun build.ts
bun test .
bun test.ts
```

The app directory also supports `bun run build` and `bun run test`. The test script builds first, then runs the full fake-Provider suite and the author checks shipped with the release. The build produces `module.json`, `runtime.js`, `test.js`, and the import entry point. The release includes the editable TypeScript, build recipe and lockfile. Chrona installs the locked packages before rebuilding the runtime and extension bundles. Tests use fake adapters and temporary directories. Runtime checks exercise source and release artifacts in Bun subprocesses without launching a real Pi session or contacting models or accounts.

## Runtime contract

The registration ID is `pi` and the protocol version is `1`. Registered execution endpoints are `health`, `start`, `status`, `inject`, `abort`, `release`, `transcript`, `native`, and `complete`. The configuration tool is `configure` and the page is `settings`. The registered `configuration.revision` is a SHA-256 digest of the effective non-sensitive configuration. The app persists the archived configuration before advertising its revision, re-registers after saving or clearing settings, and periodically retries transient registration failures. See `schema.ts` and the generated manifest for exact inputs and outputs.

Endpoints take structured camelCase fields. `start` uses the shared `runtimeStartSchema` and requires the kernel-issued `callbacks` UUID and `configurationRevision`. The app persists the full start request digest and operation receipt before launching the process. Callbacks go to `runtime-callback.event({callbackId,event})`. The app uses the authenticated module identity and the fixed callback destination. `native` dispatches to the existing operation's `handle.native(request)`, preserving the JSON fields and using the same process.

`start.providerOptions` supports `{model?,thinking?}`. A kernel-pinned `model` takes precedence and conflicts are rejected. Start and completion use `configurationRevision` to read the exact archived directory, model, reasoning effort, and sources. A missing or unavailable revision fails before adapter creation or process startup. Archives survive restarts. New contexts use newly registered settings, while queued and existing contexts keep their original revision. A change to the inherited default directory also causes an explicit failure. Skills, extensions, credentials, and other resources in the Pi directory stay under Pi's normal mutable resource rules. The operation receipt records a non-sensitive configuration snapshot and sends it to the Run as a `raw` event, `{type:"chrona_configuration",revision,configurationRevision,effective}`. It contains the configuration sources, directory, model, and reasoning effort. Pi's native events are forwarded through `ProviderEvents.raw`.

Retries with the same operation identity reuse the receipt. Changed inputs return `conflict`. An unknown start or completion retains capacity and blocks automatic replay. `abort` acknowledges a stop request. Resolving an unknown result requires a terminal receipt or trusted host evidence confirming the required stop scope. Stop evidence from a previous host can recover an operation as failed. `release` frees the in-memory handle and retains the receipt that prevents replay. If the connection drops, the app requests stop and waits for the current handle to end and persist its terminal receipt.

`complete` uses `commandKey` as the `operationId` in the shared journal and requires `configurationRevision`. It takes an optional model, reasoning effort, and system prompt, plus a required prompt and output token limit. `timeoutMs` defaults to 120000 milliseconds, and the kernel explicitly passes the admitted timeout budget. The tool returns `{operationId}` as soon as the execution identity is durable. The kernel polls `status` using that ID. A successful terminal receipt persists `{text,inputTokens,outputTokens}` and exposes it through `status.completion`. Repeated calls reuse the receipt. Successful and unconfirmed receipts from the old completion journal are migrated to the shared journal, where unconfirmed requests remain unreplayed.

Completions use the same `abort/status/release` endpoints. The app passes an optional `AbortSignal` to the Pi adapter to request shutdown. Stop evidence requires confirmed shutdown within the host's required scope and cleanup of private files. Confirmed failures or over-budget results produce a terminal failure. An unconfirmed shutdown leaves `failure:true/outcome:null`, holds capacity, and rejects release. Manual stops use the shared `failed` outcome and timeouts use `timed_out`. The kernel's stop record determines Run cancellation. The kernel settles the budget after receiving the actual result. An unknown result retains the pending budget and receipt. If the acceptance response is lost, check the original ID. After the deadline triggers a stop request, the app waits up to five more seconds for shutdown evidence and reports unknown if it remains unavailable. The general kernel also accepts synchronous completion results from existing Providers.

## Pi configuration for the service user

The app reads executable, resource, and model environment settings from `pi-host.json` in its private data directory. Run startup receives tool definitions and delegation references. The Pi subprocess requests tool calls over a local channel, and the app invokes them through the SDK with that delegation. `bun build.ts` generates the default tool extension at `adapter/resources/chrona-tools.mjs`. See [Development and startup configuration](DEVELOPMENT.md). The app can register and show its settings before an executable is configured. Health checks report execution availability.

The owner can set `profile`, `model`, and `thinking` through `configure`, or restore inherited values with `clear:true`. Both `config` and the page `form` replace the whole set of overrides. Empty form values inherit defaults. Pi's reasoning levels are `off/minimal/low/medium/high/xhigh/max`. Saving settings leaves model execution and the resources in the Pi configuration directory untouched.

The directory is selected in this order: the owner's choice, the host's `agentDir`, the service environment's `PI_CODING_AGENT_DIR`, and the service user's `~/.pi/agent`. An explicitly selected directory must already exist and be an absolute canonical path. The health check and adapter verify availability. An inherited default directory retains Pi's usual first-run creation behavior. Model and reasoning effort follow the owner override, host value, selected directory's `settings.json` defaults, and Pi's own defaults. The UI shows the actual source. The service user can differ from the interactive user. Pi continues to manage skills, extensions, prompt templates, and context in that directory.

`models` reads model IDs from `models.json` and `settings.json` in the selected directory offline and returns up to 500 IDs. It reads only those files and returns IDs without credentials, endpoints, request headers, or arbitrary display names. The files are opened without following symlinks, with a 1 MiB limit per file. Enter a model ID directly if it is absent from the list. Refresh after saving a directory change. The adapter determines account and model availability at execution time.
