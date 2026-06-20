import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vault = process.env.OBSIDIAN_VAULT || "/Users/mengma/Nutstore Files/LIMING";
const pluginDir = path.join(vault, ".obsidian", "plugins", "liming-dashboard");
const files = ["manifest.json", "main.js", "styles.css", "src/date.js", "src/paths.js", "src/tasks.js"];

for (const file of files) {
  const installed = path.join(pluginDir, file);
  const current = path.join(root, file);

  if (!existsSync(installed)) {
    console.log(`${file}: not installed yet`);
    continue;
  }

  const result = spawnSync("diff", ["-u", installed, current], {
    encoding: "utf8",
    stdio: "pipe",
  });

  if (result.status === 0) {
    console.log(`${file}: no changes`);
  } else if (result.status === 1) {
    console.log(`\n${file}:`);
    process.stdout.write(result.stdout);
  } else {
    process.stderr.write(result.stderr);
    process.exitCode = result.status || 1;
  }
}
