import {
  compactHudLayout,
  controlLayout,
  joystickPose,
} from "../../client/src/presentation";
import type { FloatingJoystick, State } from "../../client/src/types";
import type { World } from "../../client/src/world";
import type { landscapeViewport } from "./viewport";
import {
  CARGO_CAPACITY,
  RECYCLE_ARROW_OUTLINE,
  depositStation,
  nearestStation,
  recycleArrow,
  recycleCue,
  type Bounds,
  type Point,
} from "./recycle-feedback";

type Deposit = {
  amount: number;
  from: Point;
  station: State["stations"][number];
  started: number;
  flight: number;
};
type Viewport = NonNullable<ReturnType<typeof landscapeViewport>>;

const GOLD = 0xffd44e;
const MINT = 0x8af9ce;
const INK = 0x123e3b;
const MAX_DEPOSITS = 3;
const fade = (progress: number) => Math.max(0, Math.min(1, progress));

export class RecycleEffects {
  private readonly paint;
  private readonly gains;
  private readonly fullText;
  private readonly guideText;
  private deposits: Deposit[] = [];
  private fullSince = -Infinity;
  private scoreAt = -Infinity;
  private stationIndex?: number;

  constructor(
    private readonly scene: World,
    private readonly joystick: FloatingJoystick,
  ) {
    this.paint = scene.add.graphics().setDepth(20);
    this.gains = Array.from({ length: MAX_DEPOSITS }, () =>
      scene.add
        .text(0, 0, "", {
          fontSize: "24px",
          fontStyle: "bold",
          color: "#ffe477",
          stroke: "#183449",
          strokeThickness: 4,
        })
        .setDepth(21)
        .setOrigin(0.5)
        .setVisible(false),
    );
    this.fullText = scene.add
      .text(0, 0, "满载 · 去回收", {
        fontSize: "18px",
        fontStyle: "bold",
        color: "#fff1a4",
        stroke: "#183449",
        strokeThickness: 4,
      })
      .setDepth(21)
      .setOrigin(0.5)
      .setVisible(false);
    this.guideText = scene.add
      .text(0, 0, "前方回收", {
        fontSize: "16px",
        fontStyle: "bold",
        color: "#c7ffee",
        stroke: "#123e3b",
        strokeThickness: 4,
      })
      .setDepth(21)
      .setOrigin(0.5)
      .setVisible(false);
  }

  reset() {
    this.deposits = [];
    this.fullSince = -Infinity;
    this.scoreAt = -Infinity;
    this.stationIndex = undefined;
    this.paint.clear();
    this.fullText.setVisible(false);
    this.guideText.setVisible(false);
    for (const label of this.gains) label.setVisible(false);
  }

  receive(previous: State | null, next: State, self: string, now: number) {
    const cue = recycleCue(previous, next, self);
    if (!cue) return;
    if (cue.full) this.fullSince = now;
    if (!cue.deposit || !previous) return;

    const before = previous.players.find((player) => player.id === self)!;
    const after = next.players.find((player) => player.id === self)!;
    const station = depositStation(next.stations, before, after);
    const flight =
      cue.deposit >= CARGO_CAPACITY ? 220 : cue.deposit >= 5 ? 160 : 105;
    this.scoreAt = now + flight;
    if (!station) return;

    const displayed = this.scene.smooth.get(self) ?? before;
    const tail = 20 * (next.vehicleScale ?? 1);
    const from = {
      x: displayed.x - Math.cos(displayed.angle) * tail,
      y: displayed.y - Math.sin(displayed.angle) * tail - 9,
    };
    if (this.deposits.length >= MAX_DEPOSITS) this.deposits.shift();
    this.deposits.push({
      amount: cue.deposit,
      from,
      station,
      started: now,
      flight,
    });
  }

  scoreScale(now: number) {
    const phase = (now - this.scoreAt) / 260;
    return phase > 0 && phase < 1 ? 1 + Math.sin(phase * Math.PI) * 0.19 : 1;
  }

  private screen(point: Point) {
    return {
      x: this.scene.ox + point.x * this.scene.worldScale,
      y: this.scene.oy + point.y * this.scene.worldScale,
    };
  }

  private battery(x: number, y: number, size: number, alpha = 1) {
    this.paint
      .fillStyle(INK, alpha)
      .fillRoundedRect(
        x - size * 0.34,
        y - size * 0.48,
        size * 0.68,
        size,
        size * 0.18,
      );
    this.paint
      .fillStyle(GOLD, alpha)
      .fillRoundedRect(
        x - size * 0.24,
        y - size * 0.36,
        size * 0.48,
        size * 0.76,
        size * 0.12,
      );
    this.paint
      .fillStyle(0xfff4bd, alpha)
      .fillRect(x - size * 0.1, y - size * 0.59, size * 0.2, size * 0.19)
      .fillRect(x - size * 0.15, y - size * 0.2, size * 0.09, size * 0.4);
  }

  private drawDeposit(
    deposit: Deposit,
    label: (typeof this.gains)[number],
    now: number,
  ) {
    const { amount, station, started, flight } = deposit;
    const age = now - started;
    const stationCenter = this.screen(station);
    const radius = station.r * this.scene.worldScale;
    // The physical entrances of all three stations face the center of the arena.
    const inward = Math.hypot(station.x, station.y) || 1;
    const mouth = {
      x: stationCenter.x - (station.x / inward) * radius * 0.65,
      y: stationCenter.y - (station.y / inward) * radius * 0.65 - radius * 0.1,
    };
    if (age < flight) {
      this.paint
        .fillStyle(MINT, 0.32 + (0.22 * age) / flight)
        .fillCircle(mouth.x, mouth.y, 8);
      const from = this.screen(deposit.from);
      const count = Math.min(4, Math.ceil(amount / 4));
      const stagger = flight * 0.14;
      for (let i = 0; i < count; i++) {
        if (age < i * stagger) continue;
        const progress = fade((age - i * stagger) / (flight - i * stagger));
        const u = progress * progress;
        const x =
          from.x +
          (mouth.x - from.x) * u +
          Math.sin(Math.PI * u) * (i - (count - 1) / 2) * 10;
        const y = from.y + (mouth.y - from.y) * u - Math.sin(Math.PI * u) * 29;
        this.battery(x, y, 13 - 5 * u, 1 - 0.55 * u);
      }
      return;
    }

    const progress = fade((age - flight) / 560);
    const alpha = 1 - progress;
    this.paint
      .fillStyle(MINT, alpha * 0.23)
      .fillCircle(
        stationCenter.x,
        stationCenter.y - radius * 0.33,
        radius * 0.72,
      );
    this.paint
      .lineStyle(2.5, MINT, alpha * 0.9)
      .strokeEllipse(
        stationCenter.x,
        stationCenter.y,
        radius * (1.35 + progress),
        radius * (0.76 + progress * 0.6),
      );
    if (amount >= CARGO_CAPACITY) {
      this.paint
        .lineStyle(2, GOLD, alpha * 0.8)
        .strokeEllipse(
          stationCenter.x,
          stationCenter.y,
          radius * (1.65 + progress * 1.3),
          radius * (0.95 + progress),
        );
    }
    label
      .setText("+" + amount)
      .setScale(amount >= CARGO_CAPACITY ? 1.18 : 1)
      .setPosition(
        stationCenter.x,
        stationCenter.y - radius - 8 - progress * 27,
      )
      .setAlpha(1 - fade((progress - 0.55) / 0.45))
      .setVisible(true);
  }

  private guide(
    point: Point,
    viewport: Viewport,
    station: State["stations"][number],
    roverRadius: number,
    leaderboard?: Bounds,
  ) {
    const { left, top, right, capsuleBottom } = viewport;
    const { width, height } = this.scene.scale;
    const hud = compactHudLayout(
      width,
      height,
      left,
      right,
      top,
      capsuleBottom,
    );
    const controls = controlLayout(width, height, left, right);
    const reservedCircle = ({ x, y, r }: Point & { r: number }) => ({
      left: x - r - 5,
      top: y - r - 5,
      right: x + r + 5,
      bottom: y + r + 5,
    });
    const projected = this.screen(station);
    const toast = this.fullText.visible ? this.fullText.getBounds() : undefined;
    const arrow = recycleArrow(
      point,
      projected,
      {
        left: left + 3,
        top: Math.max(top, capsuleBottom) + 4,
        right: width - right - 3,
        bottom: height - 15,
      },
      [
        reservedCircle(controls.boost),
        reservedCircle(joystickPose(this.joystick, controls)),
        reservedCircle(hud.map),
        {
          left: hud.panel.x - 12,
          top: hud.panel.y - 12,
          right: hud.panel.x + hud.panel.w + 12,
          bottom: hud.panel.y + hud.panel.h + 12,
        },
        {
          left: width / 2 - 82,
          top: hud.timer.y - 12,
          right: width / 2 + 82,
          bottom: hud.timer.y + 108,
        },
        ...(leaderboard ? [leaderboard] : []),
        ...(toast
          ? [
              {
                left: toast.left - 4,
                top: toast.top - 4,
                right: toast.right + 4,
                bottom: toast.bottom + 4,
              },
            ]
          : []),
      ],
      roverRadius,
    );
    if (!arrow) return;
    this.paint.fillStyle(MINT).fillPoints(arrow.points, true);
    this.paint
      .lineStyle(RECYCLE_ARROW_OUTLINE, INK, 0.96)
      .strokePoints(arrow.points, true);
    this.guideText.setPosition(arrow.label.x, arrow.label.y).setVisible(true);
  }

  draw(active: boolean, viewport: Viewport, now: number, leaderboard?: Bounds) {
    this.paint.clear();
    this.fullText.setVisible(false);
    this.guideText.setVisible(false);
    for (const label of this.gains) label.setVisible(false);

    const state = this.scene.state;
    const player = state?.players.find((entry) => entry.id === this.scene.self);
    if (
      !active ||
      this.scene.spectating ||
      state?.phase !== "playing" ||
      !player?.connected
    ) {
      if (
        this.deposits.length ||
        this.stationIndex !== undefined ||
        Number.isFinite(this.fullSince)
      )
        this.reset();
      return;
    }

    this.deposits = this.deposits.filter(
      ({ started, flight }) => now - started < flight + 560,
    );
    this.deposits.forEach((deposit, i) =>
      this.drawDeposit(deposit, this.gains[i], now),
    );
    if (player.cargo < CARGO_CAPACITY) {
      this.stationIndex = undefined;
      this.fullSince = -Infinity;
      return;
    }

    const pose = this.scene.smooth.get(player.id) ?? player;
    const point = this.screen(pose);
    const tail = Math.max(
      13,
      31 * this.scene.worldScale * (state.vehicleScale ?? 1),
    );
    const x = point.x - Math.cos(pose.angle) * tail;
    const y = point.y - Math.sin(pose.angle) * tail - 6;
    const age = now - this.fullSince;
    if (age < 260) {
      this.paint
        .fillStyle(GOLD, (1 - age / 260) * 0.35)
        .fillCircle(x, y, 10 + age / 30);
    }
    this.battery(x, y, 13);

    if (age < 1000) {
      const width = this.scene.scale.width;
      this.fullText
        .setPosition(
          Math.max(70, Math.min(width - 70, point.x)),
          Math.max(
            viewport.capsuleBottom + 18,
            point.y - 38 - Math.min(age / 25, 13),
          ),
        )
        .setAlpha(1 - fade((age - 760) / 240))
        .setVisible(true);
    }

    this.stationIndex = nearestStation(
      state.stations,
      player,
      this.stationIndex,
    );
    if (this.stationIndex !== undefined) {
      this.guide(
        point,
        viewport,
        state.stations[this.stationIndex],
        Math.max(22, 36 * this.scene.worldScale * (state.vehicleScale ?? 1)),
        leaderboard,
      );
    }
  }
}
