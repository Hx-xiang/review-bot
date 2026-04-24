import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const schemaDirectory = "schemas";
const entries = await readdir(schemaDirectory);
const schemaFiles = entries
  .filter((entry) => entry.endsWith(".schema.json"))
  .sort()
  .map((entry) => join(schemaDirectory, entry));

let hasInvalidSchema = false;

for (const file of schemaFiles) {
  try {
    const content = await readFile(file, "utf8");
    JSON.parse(content);
    console.log(`valid ${file}`);
  } catch (error) {
    hasInvalidSchema = true;
    const message = error instanceof Error ? error.message : String(error);
    console.error(`invalid ${file}: ${message}`);
  }
}

if (hasInvalidSchema) {
  process.exitCode = 1;
}
