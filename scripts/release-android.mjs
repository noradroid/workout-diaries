#!/usr/bin/env node
// Builds the signed app bundle for Google Play. See "Releasing a new version" in README.md.
//   npm run release:android              raises versionCode by 1
//   npm run release:android -- 1.1       also sets versionName
// If anything fails, android/app/build.gradle gets its old version back.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const android = join(root, "android");
const gradleFile = join(android, "app", "build.gradle");
const bundle = join(android, "app", "build", "outputs", "bundle", "release", "app-release.aab");

function fail(msg) {
  console.error(`\n${msg}`);
  process.exit(1);
}

const name = process.argv[2];
if (name && !/^\d+(\.\d+)*$/.test(name)) fail(`"${name}" is not a version name. Use numbers and dots, e.g. 1.1`);
if (!existsSync(join(android, "keystore.properties")))
  fail('android/keystore.properties is missing. See "Signing key (once)" in README.md.');
const env = loadEnv("android", root);
const missing = ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY", "VITE_SITE_URL"].filter((k) => !env[k]);
if (missing.length) fail(`Set ${missing.join(", ")} in .env first: the app is built with them.`);

const before = readFileSync(gradleFile, "utf8");
const code = Number(/versionCode (\d+)/.exec(before)?.[1]) + 1;
const versionName = name ?? /versionName "([^"]+)"/.exec(before)?.[1];
if (!code || !versionName) fail("Couldn't find versionCode and versionName in android/app/build.gradle.");

const run = (command, cwd) => spawnSync(command, { cwd, stdio: "inherit", shell: true }).status === 0;

rmSync(bundle, { force: true });
writeFileSync(gradleFile, before.replace(/versionCode \d+/, `versionCode ${code}`).replace(/versionName "[^"]+"/, `versionName "${versionName}"`));
const gradlew = process.platform === "win32" ? ".\\gradlew.bat" : "./gradlew";
if (!run("npm run build:android", root) || !run(`${gradlew} bundleRelease`, android) || !existsSync(bundle)) {
  writeFileSync(gradleFile, before);
  fail("Release failed. The version was not changed.");
}
console.log(`\nVersion ${versionName} (${code}) is ready to upload to Play Console:\n${bundle}\nCommit android/app/build.gradle to keep the new version number.`);
