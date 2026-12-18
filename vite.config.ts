/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command, mode }) => {
  if (command === "build" && mode !== "test") {
    const env = loadEnv(mode, process.cwd(), "");
    const missing = ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"].filter((k) => !env[k]);
    if (missing.length) {
      throw new Error(`${missing.join(" and ")} not set. Set them in .env.local or in Vercel's environment variables.`);
    }
  }
  return {
    plugins: [react()],
    // Tests never read .env files, so local real values (Google client, hosted URL) can't change results.
    envDir: mode === "test" ? false : undefined,
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      include: ["src/**/*.test.{ts,tsx}"],
      env: { VITE_SUPABASE_URL: "http://127.0.0.1:54321", VITE_SUPABASE_ANON_KEY: "test-anon-key" },
    },
  };
});
