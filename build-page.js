// @bun
// runtime-map.ts
var runtimeImports = {
  react: "/runtime/react.js",
  "react/jsx-runtime": "/runtime/jsx-runtime.js",
  "react-dom": "/runtime/react-dom.js",
  "react-dom/client": "/runtime/react-dom-client.js",
  "@tanstack/react-query": "/runtime/react-query.js",
  "lucide-react": "/runtime/icons.js",
  "@chrona/web-ui": "/runtime/web-ui.js"
};
var importMap = JSON.stringify({ imports: runtimeImports });
var inlineReact = /__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE|reconcilerVersion/;
var pageSourceLimit = 256 * 1024;

// sdk/build-page.ts
var customCssLimit = 6 * 1024;
var rawColorPattern = /#[0-9a-f]{3,8}(?![\da-z_-])|\b(?:rgba?|hsla?)\s*\(/i;
var tinyFontPattern = /font-size\s*:\s*(?:(?:[0-9]|1[01])(?:\.\d+)?px|0?\.[0-6]\d*rem)\b/i;
async function buildChronaPage({ entry, module, css }) {
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(module))
    throw new Error("Invalid Chrona module name");
  const result = await Bun.build({
    entrypoints: [entry],
    format: "esm",
    target: "browser",
    minify: true,
    external: Object.keys(runtimeImports),
    define: { "process.env.NODE_ENV": '"production"' }
  });
  if (!result.success)
    throw new AggregateError(result.logs, "Cannot build Chrona page");
  const javascript = await result.outputs.find((output) => output.kind === "entry-point").text();
  const styles = await Promise.all(result.outputs.filter((output) => output.loader === "css").map((output) => output.text()));
  if (css)
    styles.push(css);
  const source = new Bun.Transpiler({ loader: "js" }).scan(javascript);
  if (!source.exports.includes("default") || source.imports.some((item) => !Object.hasOwn(runtimeImports, item.path)) || inlineReact.test(javascript))
    throw new Error("Page must export a component and use the shared runtime");
  if (styles.some((style) => /@import\b/i.test(style)))
    throw new Error("Bundle CSS imports before scoping");
  const stylesheet = styles.join(`
`).trim();
  if (stylesheet) {
    if (Buffer.byteLength(stylesheet) > customCssLimit)
      throw new Error("Custom page CSS exceeds 6 KiB; compose @chrona/web-ui slot components instead");
    if (rawColorPattern.test(stylesheet))
      throw new Error("Custom page CSS must use semantic var(--*) tokens instead of hard-coded colors");
    if (tinyFontPattern.test(stylesheet))
      throw new Error("Custom page CSS must keep font-size >= 12px (0.75rem)");
  }
  if (Buffer.byteLength(javascript) + Buffer.byteLength(stylesheet) > pageSourceLimit)
    throw new Error("Page exceeds 256 KiB");
  return { javascript, ...stylesheet ? { css: stylesheet } : {} };
}
export {
  buildChronaPage
};
