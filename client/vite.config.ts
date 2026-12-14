import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5173,
    // host: true lets you open the dev server from your phone on the same Wi-Fi
    // (needed later for testing touch drawing).
    host: true,
  },
});
