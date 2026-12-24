import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import wails from "@wailsio/runtime/plugins/vite";

/** What was generated from the server's API calls the server, and not the app that it runs in. */
const remote = (): Plugin => ({
  name: "questline-remote",
  enforce: "pre",
  resolveId(source, importer) {
    if (source === "@wailsio/runtime" && importer?.replaceAll("\\", "/").includes("/bindings/questline/api/")) {
      return fileURLToPath(new URL("./src/remote.ts", import.meta.url));
    }
  },
});

export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: Number(process.env.WAILS_VITE_PORT) || 9246,
    strictPort: true,
  },
  plugins: [remote(), svelte(), wails("./bindings")],
});
