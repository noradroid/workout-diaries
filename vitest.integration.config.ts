import { defineConfig } from "vitest/config";

// Runs against the local Supabase stack (`npm run db:start`). See tests/integration/env.ts.
export default defineConfig({
  // Never read .env files: a hosted VITE_SUPABASE_URL there would override the local stack from env.ts.
  envDir: false,
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    globalSetup: ["./tests/integration/env.ts"],
    fileParallelism: false,
    testTimeout: 20000,
  },
});
