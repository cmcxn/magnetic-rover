import test from "node:test";
import assert from "node:assert/strict";
import {
  depositStation,
  nearestStation,
  recycleArrow,
  recycleCue,
} from "../src/recycle-feedback.ts";

const car = (cargo = 0, score = 0) => ({
  id: "me",
  cargo,
  score,
  connected: true,
});
const frame = (player, patch = {}) => ({
  phase: "playing",
  roomId: "7",
  roundId: 2,
  players: [player],
  ...patch,
});

test("full and deposit cues follow fresh, local authoritative changes", () => {
  assert.deepEqual(recycleCue(frame(car(19)), frame(car(20)), "me"), {
    full: true,
    deposit: 0,
  });
  assert.deepEqual(recycleCue(frame(car(20, 5)), frame(car(0, 25)), "me"), {
    full: false,
    deposit: 20,
  });
  for (const [previous, next] of [
    [null, frame(car(20))],
    [frame(car(20)), frame(car(20))],
    [frame(car(20)), frame(car(17))],
    [frame(car(0)), frame(car(0))],
    [frame(car(19)), frame(car(20), { roundId: 3 })],
    [frame(car(19)), frame(car(20), { roomId: "8" })],
    [frame(car(19)), frame(car(20), { phase: "finished" })],
    [frame(car(19)), frame({ ...car(20), connected: false })],
    [frame(car(19)), frame({ ...car(20), id: "other" })],
  ])
    assert.equal(recycleCue(previous, next, "me"), undefined);

  assert.equal(recycleCue(frame(car(17)), frame(car(20)), "me")?.full, true);
});

test("nearest station stays selected until another is clearly closer", () => {
  const stations = [
    { x: -100, y: 0, r: 20 },
    { x: 100, y: 0, r: 20 },
  ];
  assert.equal(nearestStation(stations, { x: 5, y: 0 }), 1);
  assert.equal(nearestStation(stations, { x: 5, y: 0 }, 0), 0);
  assert.equal(nearestStation(stations, { x: 28, y: 0 }, 0), 1);
  assert.equal(nearestStation([], { x: 0, y: 0 }, 1), undefined);
});

test("deposit animation uses the station crossed even when the car ends nearer another", () => {
  const crossed = { x: 100, y: 0, r: 10, serviceRadius: 25 };
  const nearby = { x: 160, y: 45, r: 10, serviceRadius: 25 };
  assert.equal(
    depositStation([nearby, crossed], { x: 55, y: 19 }, { x: 166, y: 19 }),
    crossed,
  );
});

test("the arrow stays near the car even if the station is far outside the screen", () => {
  const car = { x: 190, y: 130 };
  const safe = { left: 20, top: 20, right: 380, bottom: 230 };
  const arrow = recycleArrow(car, { x: 950, y: 130 }, safe, [], 24);
  assert.ok(arrow);
  assert.equal(arrow.points[0].x - arrow.x, 36);
  assert.ok(arrow.x - car.x >= 55 && arrow.x - car.x <= 90);
  assert.equal(arrow.y, car.y);

  const xs = arrow.points.map(({ x }) => x);
  const ys = arrow.points.map(({ y }) => y);
  assert.equal(Math.max(...xs) - Math.min(...xs), 57);
  assert.equal(Math.max(...ys) - Math.min(...ys), 48);
});

test("a large arrow moves around the floating joystick and the car", () => {
  const car = { x: 145, y: 150 };
  const safe = { left: 15, top: 15, right: 400, bottom: 300 };
  const controls = [{ left: 199, top: 142, right: 286, bottom: 225 }];
  const arrow = recycleArrow(car, { x: 500, y: 245 }, safe, controls, 24);
  assert.ok(arrow);
  assert.ok(Math.hypot(arrow.x - car.x, arrow.y - car.y) < 130);
  const [tip] = arrow.points;
  assert.ok(
    Math.abs(
      Math.atan2(tip.y - arrow.y, tip.x - arrow.x) - Math.atan2(95, 355),
    ) < 1e-6,
  );
  assert.ok(
    arrow.points.every(({ x, y }) => x < 199 || x > 286 || y < 142 || y > 225),
  );
  assert.ok(
    arrow.points.every(
      ({ x, y }) => Math.abs(x - car.x) >= 24 || Math.abs(y - car.y) >= 24,
    ),
  );
});

test("short landscape leaves room for the full arrow and its outline", () => {
  const safe = { left: 35, top: 36, right: 533, bottom: 300 };
  const blocked = [
    { left: 435, top: 199, right: 541, bottom: 305 },
    { left: 27, top: 199, right: 133, bottom: 305 },
    { left: 19, top: 47, right: 173, bottom: 201 },
    { left: 313, top: 201, right: 547, bottom: 283 },
    { left: 204, top: 36, right: 364, bottom: 108 },
  ];
  const car = { x: 284, y: 166.4 };
  const arrow = recycleArrow(car, { x: 158.78, y: 62.05 }, safe, blocked, 24);
  assert.ok(arrow);
  assert.ok(Math.hypot(arrow.x - car.x, arrow.y - car.y) < 125);
  for (const { x, y } of arrow.points) {
    assert.ok(x - 4 >= safe.left && x + 4 <= safe.right);
    assert.ok(y - 4 >= safe.top && y + 4 <= safe.bottom);
  }
});

test("the label reads ahead of the large arrow and stays inside the viewport", () => {
  const safe = { left: 10, top: 10, right: 415, bottom: 240 };
  for (const y of [60, 120, 190]) {
    const car = { x: 240, y };
    const arrow = recycleArrow(car, { x: 920, y: y - 40 }, safe, [], 25);
    assert.ok(arrow);
    assert.ok(arrow.label.x > arrow.points[0].x + 36);
    assert.ok(arrow.label.x + 36 <= safe.right);
    assert.ok(
      arrow.label.y - 12 >= safe.top && arrow.label.y + 12 <= safe.bottom,
    );
  }
});

test("the 3× arrow and its label both fit on a crowded 480×270 screen", () => {
  const player = { x: 240, y: 140.4 };
  const station = { x: 339.78, y: 146.27 };
  const bounds = { left: 27, top: 36, right: 453, bottom: 255 };
  const blocked = [
    { left: 362, top: 164, right: 453, bottom: 255 },
    { left: 27, top: 164, right: 118, bottom: 255 },
    { left: 19, top: 47, right: 173, bottom: 201 },
    { left: 216, top: 192, right: 468, bottom: 292 },
    { left: 158, top: -4, right: 322, bottom: 116 },
  ];
  const arrow = recycleArrow(player, station, bounds, blocked, 22);
  assert.ok(arrow);
  assert.ok(arrow.label.x > arrow.points[0].x);
  assert.ok(
    Math.hypot(arrow.points[0].x - arrow.x, arrow.points[0].y - arrow.y) >=
      35.99,
  );
});

test("the direction label clears the full-cargo toast", () => {
  const bounds = { left: 27, top: 36, right: 541, bottom: 305 };
  const toast = { left: 212, top: 109, right: 356, bottom: 138 };
  const controls = [
    { left: 19, top: 47, right: 173, bottom: 201 },
    { left: 313, top: 192, right: 547, bottom: 283 },
    { left: 202, top: -4, right: 366, bottom: 116 },
    toast,
  ];
  const arrow = recycleArrow(
    { x: 284, y: 166.4 },
    { x: 284, y: -70 },
    bounds,
    controls,
    22,
  );
  assert.ok(arrow);
  assert.ok(
    arrow.label.y - 12 > toast.bottom ||
      arrow.label.y + 12 < toast.top ||
      arrow.label.x - 37 > toast.right ||
      arrow.label.x + 37 < toast.left,
  );
});
