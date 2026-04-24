import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";

import type { AnySchema, ErrorObject } from "ajv";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { FormatsPlugin } from "ajv-formats";

const require = createRequire(import.meta.url);
const addFormats: FormatsPlugin = require("ajv-formats") as FormatsPlugin;

export async function validateJsonWithSchema(
  schemaFile: string,
  value: unknown,
): Promise<string[]> {
  const schema = await readJsonFile(schemaFile);
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  await addSiblingSchemas(ajv, schemaFile);

  const validate = ajv.compile(schema);
  const valid = validate(value);

  if (valid) {
    return [];
  }

  return formatErrors(validate.errors ?? []);
}

async function addSiblingSchemas(ajv: Ajv2020, schemaFile: string): Promise<void> {
  const schemaDirectory = dirname(schemaFile);
  const schemaBasename = basename(schemaFile);
  const entries = await readdir(schemaDirectory);

  for (const entry of entries) {
    if (!entry.endsWith(".schema.json") || entry === schemaBasename) {
      continue;
    }

    const schema = await readJsonFile(join(schemaDirectory, entry));
    ajv.addSchema(schema);
  }
}

async function readJsonFile(file: string): Promise<AnySchema> {
  return JSON.parse(await readFile(file, "utf8")) as AnySchema;
}

function formatErrors(errors: ErrorObject[]): string[] {
  return errors.map((error) => {
    const path = error.instancePath || "/";
    return `${path} ${error.message ?? "is invalid"}`;
  });
}
