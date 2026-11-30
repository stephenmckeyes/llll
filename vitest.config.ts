// Vitest config — used only when running `npm test`.
// Picked up automatically from project root.

import { defineConfig } from "vitest/config";

export default defineConfig({
  // Resolve `@/*` aliases the same way tsconfig.json does — so test files can
  // `import from "@/lib/..."` without sprinkling relative paths everywhere.
  // Built into Vite/Vitest now (replaces the deprecated vite-tsconfig-paths
  // plugin, which printed a deprecation hint on every run).
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
