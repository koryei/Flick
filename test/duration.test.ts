import assert from "node:assert/strict";
import { describe, it } from "node:test";

// @ts-expect-error The website ships as plain JavaScript without type files.
import { seconds } from "../public/js/duration.js";

describe("recording length", () => {
  it("reads as minutes and seconds on both sides of one minute", () => {
    assert.deepEqual([0, 8.4, 42.6, 60, 131.05].map(seconds), ["0:00", "0:08", "0:43", "1:00", "2:11"]);
  });

  it("never shows 60 in the seconds place", () => {
    assert.equal(seconds(59.6), "1:00");
    assert.equal(seconds(119.6), "2:00");
  });

  it("is empty when the length is unknown", () => {
    assert.equal(seconds(null), "");
    assert.equal(seconds(undefined), "");
  });
});
