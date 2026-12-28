import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

describe("Open UI attribution and content compliance", () => {
  it("passes scripts/check-compliance.mjs", async () => {
    const { stdout } = await execFileAsync(process.execPath, [join(ROOT, "scripts", "check-compliance.mjs")]);
    assert.ok(stdout.includes("PASSED"));
  });
});
