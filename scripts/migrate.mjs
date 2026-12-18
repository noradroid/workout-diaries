#!/usr/bin/env node
// Migrations for a "side project" that shares a Supabase project with another app.
// The main app owns `supabase db push` and the supabase_migrations history table, so this
// project never uses them on the hosted database. Its SQL files instead live in:
//   supabase/pending/    not yet applied to the hosted project
//   supabase/completed/  applied; moved here automatically after a successful run
// See "Migrations" in README.md.
//
//   node scripts/migrate.mjs status            list pending and completed files
//   node scripts/migrate.mjs new <name>        create supabase/pending/<timestamp>_<name>.sql
//   node scripts/migrate.mjs push [--dry-run] [--yes]
//                                              link (and log in) if needed, adopt db-push history on the
//                                              first push, show the plan, confirm, apply pending files in order
//   node scripts/migrate.mjs mark-done <file>  move a pending file to completed without running it
//   node scripts/migrate.mjs local             apply completed + pending files to the local stack

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, readSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pendingDir = join(root, "supabase", "pending");
const completedDir = join(root, "supabase", "completed");
const cli = join(dirname(createRequire(import.meta.url).resolve("supabase/package.json")), "dist", "supabase.js");

const FILE_RE = /^(\d{14})_([\w-]+)\.sql$/;

function list(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => FILE_RE.test(f)).sort();
}

function parse(file) {
  const [, version, name] = FILE_RE.exec(file);
  return { file, version, name };
}

function fail(msg) {
  console.error(`error: ${msg}`);
  process.exit(1);
}

function supabase(args, { capture = false } = {}) {
  // --agent no: the CLI changes its output when it detects an AI agent; keep it the same for everyone.
  const r = spawnSync(process.execPath, [cli, ...args, "--agent", "no"], {
    cwd: root,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  return { ok: r.status === 0, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

function remoteRows(sql) {
  const r = supabase(["db", "query", "--remote", "--yes", "--output-format", "json", sql], { capture: true });
  if (!r.ok) fail(`remote query failed: ${sql}\n${r.stdout}${r.stderr}`);
  const out = JSON.parse(r.stdout.slice(r.stdout.search(/[[{]/)));
  return Array.isArray(out) ? out : out.rows;
}

function moveToCompleted(file) {
  mkdirSync(completedDir, { recursive: true });
  renameSync(join(pendingDir, file), join(completedDir, file));
}

// The project ref: SUPABASE_PROJECT_REF, else the <ref> in VITE_SUPABASE_URL (env, .env.local, .env).
function projectRef() {
  if (process.env.SUPABASE_PROJECT_REF) return process.env.SUPABASE_PROJECT_REF;
  const sources = [process.env.VITE_SUPABASE_URL ?? ""];
  for (const f of [".env.local", ".env"]) {
    const path = join(root, f);
    if (existsSync(path)) sources.push(/^VITE_SUPABASE_URL\s*=\s*["']?([^"'\s]+)/m.exec(readFileSync(path, "utf8"))?.[1] ?? "");
  }
  for (const url of sources) {
    const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co/.exec(url)?.[1];
    if (ref) return ref;
  }
  fail("no project ref: set SUPABASE_PROJECT_REF, or VITE_SUPABASE_URL in .env");
}

function ensureLinked() {
  const ref = projectRef();
  const refFile = join(root, "supabase", ".temp", "project-ref");
  const linked = existsSync(refFile) ? readFileSync(refFile, "utf8").trim() : "";
  if (linked === ref) return ref;
  if (linked) fail(`supabase/ is linked to ${linked} but this app uses ${ref}. Check .env, then: npx supabase link --project-ref ${ref}`);
  console.log(`linking ${ref}`);
  if (supabase(["link", "--project-ref", ref]).ok) return ref;
  if (process.env.SUPABASE_ACCESS_TOKEN || !process.stdin.isTTY) fail("supabase link failed");
  console.log("link failed; logging in first");
  if (!supabase(["login"]).ok || !supabase(["link", "--project-ref", ref]).ok) fail("supabase link failed");
  return ref;
}

function confirm(question) {
  process.stdout.write(`${question} [y/N] `);
  const buf = Buffer.alloc(16);
  let n = 0;
  try { n = readSync(0, buf, 0, buf.length, null); } catch { /* no stdin: treated as no */ }
  return /^y/i.test(buf.toString("utf8", 0, n).trim());
}

// First push only: files that were once applied with `supabase db push` are recorded in the
// shared history table, which makes the main project's `db push` fail on versions it doesn't have.
// Treat those files as applied and remove only their rows (same version and name).
function adoptDbPushHistory(dryRun) {
  const [{ t }] = remoteRows("select to_regclass('supabase_migrations.schema_migrations')::text as t");
  if (!t) return;
  const ours = [...list(pendingDir), ...list(completedDir)].map(parse);
  const recorded = remoteRows("select version, name from supabase_migrations.schema_migrations");
  const matches = ours.filter((m) => recorded.some((r) => r.version === m.version && r.name === m.name));
  if (matches.length === 0) return;

  const pending = new Set(list(pendingDir));
  for (const m of matches) {
    console.log(`${dryRun ? "would adopt" : "adopt"} ${m.file} (found in supabase_migrations history from an earlier db push)`);
    if (!dryRun && pending.has(m.file)) moveToCompleted(m.file);
  }
  if (dryRun) return;
  const keys = matches.map((m) => `('${m.version}', '${m.name}')`).join(", ");
  remoteRows(`delete from supabase_migrations.schema_migrations where (version, name) in (${keys}) returning version`);
}

// Asks before applying only in an interactive terminal without --yes; CI and scripts go straight through.
function push(dryRun, yes) {
  const ref = ensureLinked();
  adoptDbPushHistory(dryRun);
  const files = list(pendingDir);
  if (files.length === 0) return console.log(`nothing pending for ${ref}`);
  console.log(`pending for ${ref}:`);
  for (const file of files) console.log(`  ${file}`);
  if (dryRun) return;
  if (!yes && process.stdin.isTTY && !confirm(`apply ${files.length} file(s) to ${ref}?`)) return console.log("cancelled");
  for (const file of files) {
    console.log(`applying ${file}`);
    const r = supabase(["db", "query", "--remote", "--yes", "-f", join(pendingDir, file)], { capture: true });
    if (!r.ok) fail(`${file} failed; it stays in supabase/pending/ and later files were not run.\n${r.stdout}${r.stderr}`);
    moveToCompleted(file);
    console.log(`  done, moved to supabase/completed/`);
  }
}

// `supabase db query` runs local SQL as one prepared statement, which rejects multi-statement files,
// so the local stack is migrated with psql inside the database container. Applied files are recorded
// in the local supabase_migrations table (local only; `supabase db reset` clears it).
function local() {
  const projectId = /^project_id\s*=\s*"([^"]+)"/m.exec(readFileSync(join(root, "supabase", "config.toml"), "utf8"))?.[1];
  if (!projectId) fail("project_id not found in supabase/config.toml");
  const psql = (input, extra = []) =>
    spawnSync("docker", ["exec", "-i", `supabase_db_${projectId}`, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-q", ...extra], {
      input,
      encoding: "utf8",
    });

  const setup = psql(
    "create schema if not exists supabase_migrations;" +
      "create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);",
  );
  if (setup.status !== 0) fail(`local database not reachable (is it running? npm run db:start)\n${setup.stderr}`);
  const applied = new Set(psql("select version from supabase_migrations.schema_migrations", ["-tA"]).stdout.split(/\s+/).filter(Boolean));

  const files = [...list(completedDir).map((f) => join(completedDir, f)), ...list(pendingDir).map((f) => join(pendingDir, f))].sort((a, b) =>
    basename(a).localeCompare(basename(b)),
  );
  let count = 0;
  for (const path of files) {
    const { file, version, name } = parse(basename(path));
    if (applied.has(version)) continue;
    const sql = `${readFileSync(path, "utf8")}\n;\ninsert into supabase_migrations.schema_migrations (version, name) values ('${version}', '${name}');\n`;
    const r = psql(sql, ["-1"]);
    if (r.status !== 0) fail(`${file} failed locally\n${r.stderr}`);
    console.log(`applied ${file} (local)`);
    count++;
  }
  if (count === 0) console.log("local database is up to date");
}

function status() {
  const pending = list(pendingDir);
  const completed = list(completedDir);
  console.log(`completed (${completed.length}):`);
  for (const f of completed) console.log(`  ${f}`);
  console.log(`pending (${pending.length}):`);
  for (const f of pending) console.log(`  ${f}`);
}

function create(name) {
  if (!name || !/^[\w-]+$/.test(name)) fail("usage: node scripts/migrate.mjs new <name>  (letters, digits, _ and - only)");
  const ts = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  mkdirSync(pendingDir, { recursive: true });
  const path = join(pendingDir, `${ts}_${name}.sql`);
  writeFileSync(path, "");
  console.log(path);
}

function markDone(file) {
  const name = file && basename(file);
  if (!name || !list(pendingDir).includes(name)) fail(`not a pending file: ${file ?? "(none given)"}`);
  moveToCompleted(name);
  console.log(`moved ${name} to supabase/completed/ (not run)`);
}

const [cmd, arg] = process.argv.slice(2);
const dryRun = process.argv.includes("--dry-run");
const yes = process.argv.includes("--yes");
switch (cmd) {
  case "status": status(); break;
  case "new": create(arg); break;
  case "push": push(dryRun, yes); break;
  case "mark-done": markDone(arg); break;
  case "local": local(); break;
  default: fail("usage: node scripts/migrate.mjs <status|new <name>|push [--dry-run] [--yes]|mark-done <file>|local>");
}
