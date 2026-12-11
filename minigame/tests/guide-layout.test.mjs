import test from "node:test";
import assert from "node:assert/strict";
import { guideArtScale, guideLayout } from "../src/guide-layout.ts";

test("the unfolded guide fits two rows below the WeChat capsule", () => {
  const flat = guideLayout(924, 654, { left: 24, right: 24, top: 14, capsuleBottom: 42 });
  assert.equal(flat.columns, 2);
  assert.ok(flat.top >= 50);
  assert.ok(flat.gridTop + flat.cardHeight * 2 < flat.buttonY);
  const wide = guideLayout(844, 390, { left: 50, right: 28, top: 8, capsuleBottom: 37 });
  assert.equal(wide.columns, 4);
  assert.ok(wide.gridTop + wide.cardHeight < wide.buttonY);
});

test("guide illustrations use one scale even when only one dimension fits", () => {
  for (const [width, height] of [[188, 330], [230, 115]]) {
    const scale = guideArtScale(width, height, 214, 231);
    assert.ok(214 * scale <= width);
    assert.ok(231 * scale <= height);
    assert.ok(Math.abs(214 * scale - width) < 1e-8 || Math.abs(231 * scale - height) < 1e-8);
  }
});
