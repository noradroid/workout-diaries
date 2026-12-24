/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command, mode }) => {
  // `vite build --mode artifact`: the Claude artifact build, which stores data in the artifact and needs no Supabase.
  const artifact = mode === "artifact";
  // `vite build --mode android`: the web assets bundled into the Android app (see src/lib/native.ts).
  const android = mode === "android";
  if (command === "build" && mode !== "test" && !artifact) {
    const env = loadEnv(mode, process.cwd(), "");
    const missing = ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"].filter((k) => !env[k]);
    if (missing.length) {
      throw new Error(`${missing.join(" and ")} not set. Set them in .env.local or in Vercel's environment variables.`);
    }
  }
  return {
    plugins: [
      react(),
      // The Android app draws behind the status and navigation bars; styles.css adds the safe areas.
      android && { name: "viewport-fit", transformIndexHtml: (html: string) => html.replace("initial-scale=1", "initial-scale=1, viewport-fit=cover") },
    ],
    build: {
      outDir: artifact ? "dist-artifact" : android ? "dist-android" : "dist",
      rollupOptions: {
        output: {
          // Libraries in their own files: they change only on upgrades, so browsers keep them cached across deploys.
          manualChunks: (id) =>
            id.includes("node_modules/react") || id.includes("node_modules/scheduler") ? "react"
              : id.includes("node_modules/@supabase") ? "supabase"
              : undefined,
        },
      },
    },
    ...(artifact && {
      // Relative base: the artifact preview serves the build under a sub-path.
      base: "./",
      define: { "import.meta.env.VITE_BACKEND": JSON.stringify("artifact") },
    }),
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
