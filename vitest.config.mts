import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const src = (p = "") => fileURLToPath(new URL(`./src/${p}`, import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": src(),
      // "server-only" throws outside a React Server Components build; in unit
      // tests it should just be a no-op import.
      "server-only": src("test/server-only-stub.ts"),
    },
  },
});
