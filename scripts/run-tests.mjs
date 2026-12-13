// Runs the test files against a fresh local D1 database (real migrations applied).
//   node scripts/run-tests.mjs          -> all phases
//   node scripts/run-tests.mjs 2        -> only tests/phase2.test.ts
import { execSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";

const only = process.argv[2];
const files = readdirSync("tests")
  .filter((f) => /^phase\d+\.test\.ts$/.test(f))
  .filter((f) => !only || f === `phase${only}.test.ts`)
  .sort();
if (files.length === 0) { console.error("No matching test files."); process.exit(1); }

const run = (cmd) => execSync(cmd, { stdio: "inherit" });
rmSync(".wrangler/state", { recursive: true, force: true });
run("npx wrangler d1 migrations apply nayab-seeds-db --local");
for (const f of files) {
  const out = `.wrangler/${f.replace(".ts", ".mjs")}`;
  run(
    `npx esbuild tests/${f} --bundle --platform=node --format=esm --external:wrangler --external:jose --outfile=${out} --log-level=error ` +
      `--banner:js="import{createRequire}from'module';const require=createRequire(import.meta.url);"`
  );
  run(`node ${out}`);
}
