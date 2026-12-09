import test from "node:test";
import assert from "node:assert/strict";
import { landscapeViewport } from "../src/viewport.ts";

test("sharing can leave portrait window metrics mixed into the landscape game", () => {
  const landscape = {
    windowWidth: 844, windowHeight: 390,
    safeArea: { left: 47, right: 797, top: 0, bottom: 369 },
  };
  const portraitArea = { left: 0, right: 390, top: 47, bottom: 810 };
  const before = landscapeViewport(landscape, 40);
  assert.equal(before.right, 59);
  assert.equal(
    landscapeViewport({ windowWidth: 390, windowHeight: 844, safeArea: portraitArea }, 112, before),
    before,
  );
  assert.deepEqual(
    landscapeViewport({ ...landscape, safeArea: portraitArea }, 112, before),
    before,
  );
  const stable = landscapeViewport({
    ...landscape, safeArea: { ...landscape.safeArea, right: 784, top: 12 },
  }, 43, before);
  assert.equal(stable.right, 72);
  assert.equal(stable.top, 12);
  assert.equal(stable.capsuleBottom, 43);
});
