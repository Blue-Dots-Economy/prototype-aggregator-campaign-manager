import { defineConfig } from "vitest/config";

// Unit tests exercise handlers directly, without turning them into browser RPC stubs.
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { maxWorkers: 2 },
});