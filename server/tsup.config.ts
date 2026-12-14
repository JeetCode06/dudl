import { defineConfig } from "tsup";

// Bundles the server into dist/index.js for production.
// @dudl/shared is plain .ts source, so it must be bundled in (noExternal);
// real npm dependencies (socket.io, dotenv) stay external and load from node_modules.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node20",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  noExternal: ["@dudl/shared"],
});
