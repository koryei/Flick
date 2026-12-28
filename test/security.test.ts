import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildGithubBlobUrl, buildLibraryMediaPath, buildRawGithubUrl, isSafeRelativePath } from "../src/lib/safe-url.ts";
import { buildFtsMatchQuery } from "../src/repositories/d1-repository.ts";

describe("Security and URL helpers", () => {
  it("blocks path traversal, absolute URLs, backslashes, and query injection", () => {
    assert.equal(isSafeRelativePath("by-app/Bevel/shots/video.mp4"), true);
    assert.equal(isSafeRelativePath("../secret.txt"), false);
    assert.equal(isSafeRelativePath("a/../../b"), false);
    assert.equal(isSafeRelativePath("/etc/passwd"), false);
    assert.equal(isSafeRelativePath("https://evil.example/a.mp4"), false);
    assert.equal(isSafeRelativePath("javascript:alert(1)"), false);
    assert.equal(isSafeRelativePath("foo\\bar"), false);
    assert.equal(isSafeRelativePath("foo/bar?token=1"), false);
  });

  it("builds properly encoded GitHub raw and blob URLs", () => {
    const raw = buildRawGithubUrl(
      "21ar/open-ui",
      "9cb21bdeb84792eefdb07a08a99145890113c048",
      buildLibraryMediaPath("by-app/LG Electronics/motion/199/video.mp4")
    );
    assert.equal(
      raw,
      "https://raw.githubusercontent.com/21ar/open-ui/9cb21bdeb84792eefdb07a08a99145890113c048/library/by-app/LG%20Electronics/motion/199/video.mp4"
    );

    const blob = buildGithubBlobUrl("21ar/open-ui", "main", "guides/apps/bevel/DESIGN.md");
    assert.equal(blob, "https://github.com/21ar/open-ui/blob/main/guides/apps/bevel/DESIGN.md");
    assert.equal(buildRawGithubUrl("evil/repo", "main", "../x"), null);
    assert.equal(buildRawGithubUrl("21ar/open-ui", "main/../../x", "a.md"), null);
  });

  it("sanitizes FTS5 queries so operators and quotes cannot break SQL", () => {
    assert.equal(buildFtsMatchQuery('carousel "swipe" OR NEAR(a,b)'), '"carousel"* AND "swipe"* AND "OR"* AND "NEAR"* AND "a"* AND "b"*');
    assert.equal(buildFtsMatchQuery("   *** :::   "), null);
  });
});
