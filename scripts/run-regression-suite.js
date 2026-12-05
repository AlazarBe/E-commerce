import { spawnSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const scriptsDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptsDirectory, "..");
const testFiles = (await readdir(scriptsDirectory, { withFileTypes: true }))
  .filter((entry) => entry.isFile() && /^test-[^/]+\.js$/.test(entry.name))
  .map((entry) => entry.name)
  .sort();

if (testFiles.length === 0) {
  console.error("No standalone regression scripts were found.");
  process.exitCode = 1;
} else {
  const failures = [];

  console.log(`Running ${testFiles.length} standalone regression scripts.`);

  for (const file of testFiles) {
    console.log(`\n=== ${file} ===`);
    const result = spawnSync(process.execPath, [path.join(scriptsDirectory, file)], {
      cwd: projectRoot,
      stdio: "inherit",
    });

    if (result.error || result.status !== 0) {
      const reason = result.error
        ? `could not start: ${result.error.message}`
        : result.signal
          ? `terminated by ${result.signal}`
          : `exited with code ${result.status}`;
      failures.push({ file, reason });
      console.error(`FAIL: ${file} ${reason}`);
    } else {
      console.log(`PASS: ${file}`);
    }
  }

  console.log(
    `\nRegression suite: ${testFiles.length - failures.length}/${testFiles.length} passed; ${failures.length} failed.`
  );

  if (failures.length > 0) {
    console.error("Failed scripts:");
    for (const failure of failures) {
      console.error(`- ${failure.file}: ${failure.reason}`);
    }
    process.exitCode = 1;
  }
}
