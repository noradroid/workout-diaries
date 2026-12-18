#!/usr/bin/env node
// Runs the Vite dev server against the local Supabase stack (start it with `npm run db:start`),
// whatever .env says. The login screen then offers "Dev sign-in (local)".
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const bin = (pkg, rel) => join(dirname(require.resolve(`${pkg}/package.json`)), rel);

const r = spawnSync(process.execPath, [bin("supabase", "dist/supabase.js"), "status", "-o", "json"], { encoding: "utf8" });
let status;
try { status = JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))); } catch { status = {}; }
if (r.status !== 0 || !status.API_URL || !status.ANON_KEY) {
  console.error("Local Supabase is not running. Start it with `npm run db:start`.");
  process.exit(1);
}

const env = { ...process.env, VITE_SUPABASE_URL: status.API_URL, VITE_SUPABASE_ANON_KEY: status.ANON_KEY, VITE_GOOGLE_CLIENT_ID: "" };
const vite = spawn(process.execPath, [bin("vite", "bin/vite.js"), ...process.argv.slice(2)], { stdio: "inherit", env });
vite.on("exit", (code) => process.exit(code ?? 0));
