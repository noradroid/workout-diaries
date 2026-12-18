import { defineConfig } from "vitest/config";

// Runs against the local Supabase stack (`npm run db:start`). See tests/integration/env.ts.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    globalSetup: ["./tests/integration/env.ts"],
    fileParallelism: false,
    testTimeout: 20000,
  },
});
