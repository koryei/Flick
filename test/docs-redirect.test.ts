import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createApp, KORYEI, SITE } from "./helpers.ts";

describe("/docs on the website", () => {
  it("redirects to the docs address on the same domain, keeping the page and query", async () => {
    const app = createApp();
    const cases = [
      [`${KORYEI}/docs`, "https://docs.design.koryei.tech/"],
      [`${KORYEI}/docs/limits?x=1`, "https://docs.design.koryei.tech/limits?x=1"],
      [`${SITE}/docs/`, "https://docs.design.aarav.wtf/"],
      [`${SITE}/docs//evil.example`, "https://docs.design.aarav.wtf//evil.example"],
    ];
    for (const [from, to] of cases) {
      const response = await app.call(from);
      assert.equal(response.status, 301, from);
      assert.equal(response.headers.get("Location"), to, from);
    }
  });

  it("leaves look-alike paths to the website", async () => {
    const assets = { fetch: async () => new Response("website") };
    const app = createApp({ ASSETS: assets });
    assert.equal(await (await app.call(`${KORYEI}/docsearch`)).text(), "website");
  });
});
