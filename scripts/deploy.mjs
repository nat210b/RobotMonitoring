/**
 * Builds the app and packs it into ./deploy, laid out as a release folder for the server:
 *
 *   deploy/
 *     update.ps1       updates the server's app from package/ (backup + rollback), paths found automatically
 *     package/         the build: standalone server, node_modules, static files, start.mjs, .env
 *     update-robot-monitoring-<yyyy-mm-dd>.zip   update.ps1 + package/: copy this to the server
 *
 * Nothing else ships (no service XML, no README); the steps are in scripts/deploy-readme.md.
 * The .env that ships holds only the keys listed in .env.example (not other secrets of this PC), and
 * update.ps1 copies it only when the server has no .env yet.
 *
 * Usage: npm run deploy
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const dist = join(root, "deploy");
const out = join(dist, "package");
const standalone = join(root, ".next", "standalone");

const step = (text) => console.log(`\n▶ ${text}`);
const copy = (from, to) => cpSync(from, to, { recursive: true, dereference: true });

step("Building (next build)");
const build = spawnSync(process.execPath, ["--import", "./scripts/load-env.mjs", join("node_modules", "next", "dist", "bin", "next"), "build"], { stdio: "inherit", cwd: root });
if (build.status !== 0) process.exit(build.status ?? 1);
if (!existsSync(join(standalone, "server.js"))) {
  console.error('No .next/standalone/server.js: check that next.config.ts has output: "standalone".');
  process.exit(1);
}

step("Writing ./deploy");
rmSync(dist, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
copy(standalone, out);
copy(join(root, ".next", "static"), join(out, ".next", "static"));
if (existsSync(join(root, "public"))) copy(join(root, "public"), join(out, "public"));
const hasEnv = existsSync(join(root, ".env"));
if (hasEnv) {
  // Only the app's own settings: this PC's .env may hold unrelated secrets (e.g. for reporting tools)
  const keyOf = (line) => /^\s*([A-Z0-9_]+)\s*=/.exec(line)?.[1];
  const wanted = new Set(readFileSync(join(root, ".env.example"), "utf8").split(/\r?\n/).map(keyOf).filter(Boolean));
  const lines = readFileSync(join(root, ".env"), "utf8").split(/\r?\n/).filter((line) => wanted.has(keyOf(line)));
  writeFileSync(join(out, ".env"), lines.join("\n") + "\n");
}

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
writeFileSync(
  join(out, "package.json"),
  JSON.stringify({ name: `${pkg.name}-deploy`, version: pkg.version, private: true, scripts: { start: "node start.mjs" } }, null, 2) + "\n",
);
copy(join(root, "scripts", "deploy-start.mjs"), join(out, "start.mjs"));
copy(join(root, "scripts", "update-server.ps1"), join(dist, "update.ps1"));

step("Zipping");
const zip = `update-robot-monitoring-${new Date().toLocaleDateString("sv-SE")}.zip`;
// Windows' own tar (bsdtar) writes zip files; a GNU tar on PATH would not
const tar = process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "bsdtar";
const packed = spawnSync(tar, ["-a", "-c", "-f", zip, "update.ps1", "package"], { stdio: "inherit", cwd: dist });
if (packed.status !== 0) process.exit(packed.status ?? 1);

console.log(`\n* Ready: ${join(dist, zip)}`);
if (!hasEnv) console.log("  ! No .env found: a first install needs one.");
else console.log("  The zip holds package/.env with the MongoDB password: send it only to the servers, and delete it afterwards.");
console.log("  On the server: extract the zip into <project>\\update-robot-monitoring-<yyyy-mm-dd>\\ then run update.ps1 -CheckOnly and update.ps1 (steps: scripts/deploy-readme.md).");
