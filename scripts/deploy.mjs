import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vault = process.env.OBSIDIAN_VAULT || "/Users/mengma/Nutstore Files/LIMING";
const pluginDir = path.join(vault, ".obsidian", "plugins", "liming-dashboard");
const files = ["main.js", "styles.css", "manifest.json"];
const sourceFiles = ["date.js", "paths.js", "tasks.js"];

async function main() {
  await mkdir(pluginDir, { recursive: true });

  for (const file of files) {
    const source = path.join(root, file);
    const target = path.join(pluginDir, file);
    await copyFile(source, target);
    console.log(`copied ${file}`);
  }

  const sourceDir = path.join(pluginDir, "src");
  await rm(sourceDir, { force: true, recursive: true });
  await mkdir(sourceDir, { recursive: true });

  for (const file of sourceFiles) {
    const source = path.join(root, "src", file);
    const target = path.join(sourceDir, file);
    await copyFile(source, target);
    console.log(`copied src/${file}`);
  }

  const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
  console.log(`deployed ${manifest.name} ${manifest.version} to ${pluginDir}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
