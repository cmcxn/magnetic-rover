import test from "node:test";
import assert from "node:assert/strict";
import { ResultHold } from "../src/result-hold.ts";

const frame = (phase, roomId = "1", roundId = 3) => ({
  phase,
  roomId,
  roundId,
  ...(phase === "finished" ? { results: [{ id: "me", score: 20 }] } : {}),
});

test("the finished score stays shareable for at most 30 seconds from the first result", () => {
  const hold = new ResultHold();
  const finished = frame("finished");
  const lobby = frame("lobby");
  hold.observe(finished, 1000);
  hold.observe(finished, 9000);
  hold.observe(lobby, 11000);
  assert.equal(hold.view(lobby, 11000), finished);
  assert.equal(hold.view(lobby, 30999), finished);
  assert.equal(hold.view(lobby, 31000), lobby);
});

test("manual exit dismisses the share panel without reopening it on repeated final snapshots", () => {
  const hold = new ResultHold();
  const finished = frame("finished");
  const lobby = frame("lobby");
  hold.observe(finished, 1000);
  hold.dismiss();
  hold.observe(finished, 1100);
  hold.observe(lobby, 1200);
  assert.equal(hold.view(lobby, 1200), lobby);
});

test("a new match, room or disconnected session clears the preserved result", () => {
  for (const next of [frame("playing", "1", 4), frame("lobby", "2"), null]) {
    const hold = new ResultHold();
    hold.observe(frame("finished"), 1000);
    hold.observe(next, 1200);
    assert.equal(hold.view(next, 1200), next);
    const lobby = frame("lobby");
    assert.equal(hold.view(lobby, 1200), lobby);
  }
});
