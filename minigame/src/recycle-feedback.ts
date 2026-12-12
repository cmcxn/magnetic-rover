import type { State } from "../../client/src/types";

export const CARGO_CAPACITY = 20;
export type Point = { x: number; y: number };
type Station = State["stations"][number];
export type Bounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export function recycleCue(
  previous: State | null,
  next: State,
  playerId: string,
) {
  if (
    previous?.phase !== "playing" ||
    next.phase !== "playing" ||
    previous.roomId !== next.roomId ||
    previous.roundId !== next.roundId
  )
    return;
  const before = previous.players.find((p) => p.id === playerId);
  const after = next.players.find((p) => p.id === playerId);
  if (
    !before ||
    !after ||
    before.connected === false ||
    after.connected === false
  )
    return;
  const full = before.cargo < CARGO_CAPACITY && after.cargo >= CARGO_CAPACITY;
  const deposit = Math.max(0, after.score - before.score);
  if (full || deposit) return { full, deposit };
}

export function nearestStation(
  stations: readonly Station[],
  player: Point,
  current?: number,
) {
  const distances = stations.map((station) =>
    Math.max(
      0,
      Math.hypot(player.x - station.x, player.y - station.y) -
        (station.serviceRadius ?? station.r),
    ),
  );
  if (!distances.length) return;
  let nearest = 0;
  for (let i = 1; i < distances.length; i++) {
    if (distances[i] < distances[nearest]) nearest = i;
  }
  const retained = current === undefined ? undefined : distances[current];
  return retained !== undefined &&
    distances[nearest] + Math.max(16, retained * 0.12) >= retained
    ? current
    : nearest;
}

export function depositStation(
  stations: readonly Station[],
  before: Point,
  after: Point,
) {
  const dx = after.x - before.x;
  const dy = after.y - before.y;
  const length = Math.hypot(dx, dy);
  let first: Station | undefined;
  let firstEntry = Infinity;
  let closest: Station | undefined;
  let closestDistance = Infinity;
  for (const station of stations) {
    const x = station.x - before.x;
    const y = station.y - before.y;
    const along = length ? (x * dx + y * dy) / length : 0;
    const side = length ? Math.abs(x * dy - y * dx) / length : Math.hypot(x, y);
    const radius = station.serviceRadius ?? station.r;
    const distance =
      Math.hypot(side, along - Math.max(0, Math.min(length, along))) - radius;
    if (distance < closestDistance) {
      closest = station;
      closestDistance = distance;
    }
    if (distance > 0) continue;
    const entry = Math.max(
      0,
      along - Math.sqrt(Math.max(0, radius * radius - side * side)),
    );
    if (entry < firstEntry) {
      first = station;
      firstEntry = entry;
    }
  }
  return first ?? closest;
}

const contains = (bounds: Bounds, point: Point) =>
  point.x >= bounds.left &&
  point.x <= bounds.right &&
  point.y >= bounds.top &&
  point.y <= bounds.bottom;

const ARROW_SCALE = 3;
const ARROW_VERTICES = [
  [12, 0],
  [-7, -8],
  [-4, 0],
  [-7, 8],
];
export const RECYCLE_ARROW_OUTLINE = 2.6 * ARROW_SCALE;

export function recycleArrow(
  player: Point,
  station: Point,
  bounds: Bounds,
  blocked: readonly Bounds[],
  roverRadius: number,
) {
  const dx = station.x - player.x;
  const dy = station.y - player.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return;

  // Aim from the car to the station, even if a control shifts the arrow to one side.
  const cos = dx / distance;
  const sin = dy / distance;
  const vertices = ARROW_VERTICES.map(([x, y]) => ({
    x: (x * cos - y * sin) * ARROW_SCALE,
    y: (x * sin + y * cos) * ARROW_SCALE,
  }));
  const stroke = Math.ceil(RECYCLE_ARROW_OUTLINE / 2) + 1;
  const arrowShape = {
    left: Math.min(...vertices.map((p) => p.x)) - stroke,
    top: Math.min(...vertices.map((p) => p.y)) - stroke,
    right: Math.max(...vertices.map((p) => p.x)) + stroke,
    bottom: Math.max(...vertices.map((p) => p.y)) + stroke,
  };
  const labelHalfWidth = 37;
  const labelHalfHeight = 12;
  const tipGap = 12 * ARROW_SCALE + stroke + 5;
  const ahead =
    tipGap + Math.abs(cos) * labelHalfWidth + Math.abs(sin) * labelHalfHeight;
  const across =
    18 + Math.abs(sin) * labelHalfWidth + Math.abs(cos) * labelHalfHeight;
  // On short screens the label can sit above or below the tip while staying ahead.
  const labelOffsets = [
    { x: cos * ahead, y: sin * ahead },
    { x: cos * tipGap + sin * across, y: sin * tipGap - cos * across },
    { x: cos * tipGap - sin * across, y: sin * tipGap + cos * across },
  ];
  const rover = {
    left: player.x - roverRadius,
    top: player.y - roverRadius,
    right: player.x + roverRadius,
    bottom: player.y + roverRadius,
  };
  const obstacles = [...blocked, rover];
  const lead = Math.max(74, roverRadius + 34);

  for (const labelOffset of labelOffsets) {
    const labelShape = {
      left: labelOffset.x - labelHalfWidth,
      right: labelOffset.x + labelHalfWidth,
      top: labelOffset.y - labelHalfHeight,
      bottom: labelOffset.y + labelHalfHeight,
    };
    const safe = {
      left: bounds.left - Math.min(arrowShape.left, labelShape.left),
      top: bounds.top - Math.min(arrowShape.top, labelShape.top),
      right: bounds.right - Math.max(arrowShape.right, labelShape.right),
      bottom: bounds.bottom - Math.max(arrowShape.bottom, labelShape.bottom),
    };
    if (safe.right <= safe.left || safe.bottom <= safe.top) continue;

    const reserved: Bounds[] = [];
    for (const rect of obstacles) {
      for (const shape of [arrowShape, labelShape]) {
        reserved.push({
          left: rect.left - shape.right,
          top: rect.top - shape.bottom,
          right: rect.right - shape.left,
          bottom: rect.bottom - shape.top,
        });
      }
    }
    const anchor = {
      x: Math.max(safe.left, Math.min(safe.right, player.x + cos * lead)),
      y: Math.max(safe.top, Math.min(safe.bottom, player.y + sin * lead)),
    };
    const place = closestFreePoint(anchor, safe, reserved);
    if (place) {
      const { x, y } = place;
      return {
        x,
        y,
        points: vertices.map((point) => ({ x: x + point.x, y: y + point.y })),
        label: { x: x + labelOffset.x, y: y + labelOffset.y },
      };
    }
  }
}

function closestFreePoint(
  anchor: Point,
  safe: Bounds,
  blocked: readonly Bounds[],
) {
  const available = (point: Point) =>
    contains(safe, point) && !blocked.some((rect) => contains(rect, point));
  if (available(anchor)) return anchor;

  const xs = [anchor.x, safe.left, safe.right];
  const ys = [anchor.y, safe.top, safe.bottom];
  for (const rect of blocked) {
    xs.push(rect.left - 1, rect.right + 1);
    ys.push(rect.top - 1, rect.bottom + 1);
  }
  let place: Point | undefined;
  let nearest = Infinity;
  for (const x of xs) {
    if (x < safe.left || x > safe.right) continue;
    for (const y of ys) {
      const offset = (x - anchor.x) ** 2 + (y - anchor.y) ** 2;
      if (offset < nearest && available({ x, y })) {
        nearest = offset;
        place = { x, y };
      }
    }
  }
  return place;
}
