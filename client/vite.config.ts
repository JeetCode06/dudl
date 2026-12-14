import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5173,
    // Expose on the local network for testing on mobile devices.
    host: true,
  },
});
