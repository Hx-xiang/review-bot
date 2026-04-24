import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { describe, expect, it } from "vitest";

import { validateSchemaFiles } from "../../src/shared/schema-validation.js";

describe("validateSchemaFiles", () => {
  it("reports valid and invalid JSON schema files", async () => {
    const directory = join(tmpdir(), `review-bot-schema-test-${String(Date.now())}`);
    await mkdir(directory, { recursive: true });

    try {
      const validFile = join(directory, "valid.schema.json");
      const invalidFile = join(directory, "invalid.schema.json");

      await writeFile(validFile, JSON.stringify({ title: "Valid", type: "object" }));
      await writeFile(invalidFile, "{ invalid json");

      const result = await validateSchemaFiles([validFile, invalidFile]);

      expect(result.valid).toBe(false);
      expect(result.results[0]).toEqual({ file: validFile, valid: true });
      expect(result.results[1]?.file).toBe(invalidFile);
      expect(result.results[1]?.valid).toBe(false);
      expect(result.results[1]).toHaveProperty("error", expect.stringContaining("Expected"));
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
