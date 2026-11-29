import { join } from "node:path";
import { buildChronaPage } from "./build-page.js";

const { javascript } = await buildChronaPage({ entry: join(import.meta.dir, "settings-ui.tsx"), module: "pi" });
await Bun.write(join(import.meta.dir, "settings-bundle.js"), `export const javascript = ${JSON.stringify(javascript)};
`);
