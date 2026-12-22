/**
 * Installs the packed package in a new project, the way a user would. Every entry point must load
 * in Node, Bun and Deno, and the README example must type-check in a strict project.
 * Usage: node scripts/check-package.mjs <file.tgz>. Set REQUIRE_ALL=1 to fail on a missing runtime.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const tarball = resolve(process.argv[2] ?? "");
const root = resolve(import.meta.dirname, "..");
const project = mkdtempSync(join(tmpdir(), "computer-package-"));
const { name, exports } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const windows = process.platform === "win32";
// Windows runs these through a shell, which splits paths at spaces.
const quote = (path) => (windows ? `"${path}"` : path);

/** Runs a command in the new project and returns false only when the program is not installed. */
function run(command, args) {
  const result = spawnSync(command, args, { cwd: project, encoding: "utf8", shell: windows });
  const missing =
    result.error?.code === "ENOENT" || (windows && /not recognized/u.test(result.stderr));
  if (missing && process.env.REQUIRE_ALL !== "1") return false;
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(" ")} failed\n${result.stdout}${result.stderr}`);
  return true;
}

// The project file comes first: without one, npm installs into a parent folder.
writeFileSync(join(project, "package.json"), '{ "private": true, "type": "module" }\n');
run("npm", ["install", "--no-audit", "--no-fund", quote(tarball)]);

const entries = Object.keys(exports).map((path) => name + path.slice(1));
const loads = entries.map((entry) => `await import("${entry}");`).join("\n");
writeFileSync(join(project, "load.mjs"), `${loads}\n`);
for (const [runtime, ...args] of [
  ["node"],
  ["bun"],
  ["deno", "run", "--allow-read", "--allow-env"],
])
  console.log(
    `${runtime}: ${run(runtime, [...args, "load.mjs"]) ? "loads" : "not installed, skipped"}`,
  );

const example = /```ts\r?\n([\s\S]*?)```/u.exec(readFileSync(join(root, "README.md"), "utf8"));
if (example === null) throw new Error("README.md has no ts example");
writeFileSync(join(project, "bot.ts"), example[1]);
const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
for (const [module, resolution] of [
  ["nodenext", "nodenext"],
  ["esnext", "bundler"],
]) {
  const options = { module, moduleResolution: resolution, strict: true, noEmit: true };
  const types = {
    target: "es2023",
    types: ["node"],
    typeRoots: [join(root, "node_modules/@types")],
  };
  const config = { compilerOptions: { ...options, ...types }, files: ["bot.ts"] };
  writeFileSync(join(project, "tsconfig.json"), JSON.stringify(config));
  run("node", [quote(tsc), "-p", "."]);
  console.log(`types: the README example passes with ${resolution}`);
}
