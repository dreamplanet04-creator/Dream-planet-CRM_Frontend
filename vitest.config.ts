import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  // Tests must not read the developer's `.env` (Firebase config): the suite pins the
  // CRM's demo-mode behaviour and mocks Firebase explicitly where needed.
  envDir: path.resolve(__dirname, "src/test"),
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // Page-level manager tests render the whole CRM screen and load every catalog
    // through a mocked `fetch`; on a busy machine a few of them need more than the
    // default five seconds, which shows up as false timeouts rather than slow code.
    testTimeout: 20000,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
