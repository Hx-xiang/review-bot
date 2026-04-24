import { readFile } from "node:fs/promises";

export type SchemaValidationResult =
  | {
      file: string;
      valid: true;
    }
  | {
      file: string;
      valid: false;
      error: string;
    };

export interface SchemaValidationSummary {
  valid: boolean;
  results: SchemaValidationResult[];
}

export async function validateSchemaFiles(files: string[]): Promise<SchemaValidationSummary> {
  const results = await Promise.all(files.map((file) => validateSchemaFile(file)));

  return {
    valid: results.every((result) => result.valid),
    results,
  };
}

async function validateSchemaFile(file: string): Promise<SchemaValidationResult> {
  try {
    const content = await readFile(file, "utf8");
    JSON.parse(content);
    return { file, valid: true };
  } catch (error) {
    return {
      file,
      valid: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
