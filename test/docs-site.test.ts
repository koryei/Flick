import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { BONUS_DAYS, BONUS_LIMIT, DAILY_LIMIT, MAX_KEYS_PER_USER } from "../src/auth/quota.ts";
import { createConfig } from "../src/config.ts";
import { buildOpenApiSpec } from "../src/http/openapi.ts";
import { bearer, createApp, signIn } from "./helpers.ts";

const page = (name: string) => readFileSync(new URL(`../docs-site/docs/${name}`, import.meta.url), "utf8");

// These fail when the code changes and the documentation is left behind.
describe("The documentation matches the code", () => {
  it("lists every MCP tool and input", async () => {
    const app = createApp();
    const key = await (await signIn(app)).createKey();
    const response = await app.call("https://mcp.design.koryei.tech", {
      method: "POST",
      headers: bearer(key),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    const { result } = (await response.json()) as {
      result: { tools: { name: string; inputSchema: { properties: Record<string, unknown> } }[] };
    };
    const text = page("connect.mdx");
    for (const tool of result.tools) {
      const row = text.split("\n").find((line) => line.startsWith(`| \`${tool.name}\``));
      assert.ok(row, `connect.mdx has no row for ${tool.name}`);
      for (const input of Object.keys(tool.inputSchema.properties)) {
        assert.ok(row.includes(`\`${input}\``), `connect.mdx misses ${tool.name}.${input}`);
      }
    }
  });

  it("lists every REST endpoint and parameter", () => {
    const spec = buildOpenApiSpec(createConfig()) as {
      paths: Record<string, { get: { parameters?: { name: string; in: string }[] } }>;
    };
    const text = page("api-reference.md");
    for (const [path, { get }] of Object.entries(spec.paths)) {
      assert.ok(text.includes(path), `api-reference.md misses ${path}`);
      for (const parameter of get.parameters ?? []) {
        if (parameter.in !== "query") continue;
        assert.ok(text.includes(`\`${parameter.name}\``), `api-reference.md misses ${parameter.name}`);
      }
    }
  });

  it("states the limits the code enforces", () => {
    const { apiRateLimit, mcpRateLimit } = createConfig();
    const text = page("limits.md");
    for (const line of [
      `| Every account | ${DAILY_LIMIT} |`,
      `| After **Get more requests** | ${BONUS_LIMIT.toLocaleString("en-US")}, for ${BONUS_DAYS} days |`,
      `${MAX_KEYS_PER_USER} keys`,
      `| API | ${apiRateLimit.limit} |`,
      `| AI tools (MCP) | ${mcpRateLimit.limit} |`,
    ]) {
      assert.ok(text.includes(line), `limits.md should say "${line}"`);
    }
  });
});
