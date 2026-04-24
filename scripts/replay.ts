import { readFile } from "node:fs/promises";

import { runLocalReplay } from "../src/harness/local-replay.js";

const fixturePath = process.argv[2];

if (!fixturePath) {
  console.error("usage: npm run replay -- <fixture.json>");
  process.exitCode = 1;
} else {
  const fixture: unknown = JSON.parse(await readFile(fixturePath, "utf8"));
  const result = runLocalReplay(fixture);

  console.log(
    JSON.stringify(
      {
        execution: result.execution,
        executionReport: result.executionReport,
        traceEvents: result.traceEvents,
        findings: result.findings,
        reviewComments: result.reviewComments,
      },
      null,
      2,
    ),
  );
}
