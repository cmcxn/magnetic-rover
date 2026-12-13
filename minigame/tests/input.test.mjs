import { cloudSocketPath, cloudTarget } from "../src/cloud.ts";
import { landscapeViewport } from "../src/viewport.ts";
import { ResultHold } from "../src/result-hold.ts";
import { StateDecoder } from "../../client/src/state-codec.ts";
import { EntryGuide, GUIDE_KEY } from "../../client/src/onboarding.ts";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import ts from "../../client/node_modules/typescript/lib/typescript.js";
import * as types from "../../client/src/types.ts";
import { skillView } from "../../client/src/presentation.ts";
import { FrameMetrics } from "../../client/src/performance.ts";
const ast = ts.createSourceFile(
  "main.ts",
  fs.readFileSync(new URL("../src/main.ts", import.meta.url), "utf8"),
  ts.ScriptTarget.Latest,
  true,
);
const compiled = ts.transpileModule(
  ts.createPrinter().printFile(
    ts.factory.updateSourceFile(
      ast,
      ast.statements.filter((s) => !ts.isImportDeclaration(s)),
    ),
  ),
  {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.None,
    },
  },
).outputText;
function harness({ launchQuery, connectOnStart = true, savedToken = "" } = {}) {
  let panel,
    tutorial,
    now = 1000,
    post;
  const events = {},
    sockets = [],
    sent = [];
  const timers = new Map();
  let timerId = 0;
  const storage = new Map([["rover.spike.token:wss://cb.chenmin.org/ws?wechat=1", savedToken]]);
  const wx = {
    getWindowInfo: () => ({ windowWidth: 844, windowHeight: 390 }),
    getLaunchOptionsSync: () => ({ query: launchQuery }),
    getStorageSync: (key) => storage.get(key) ?? "",
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: (key) => storage.delete(key),
    setClipboardData() {},
    showModal() {},
    connectSocket: () => {
      const handlers = {};
      const s = {
        send: (o) => sent.push(JSON.parse(o.data)),
        close() {},
        onOpen: (f) => (handlers.open = f),
        onMessage: (f) => (handlers.message = f),
        onError: (f) => (handlers.error = f),
        onClose: (f) => (handlers.close = f),
        handlers,
      };
      sockets.push(s);
      return s;
    },
  };
  for (const event of [
    "KeyDown",
    "KeyUp",
    "TouchStart",
    "TouchMove",
    "TouchEnd",
    "TouchCancel",
    "Hide",
    "Show",
    "ShareAppMessage",
    "WindowResize",
  ])
    wx["on" + event] = (f) => (events[event] = f);
  class Panel {
    invalidate() {}
    constructor(model, actions) {
      panel = this;
      this.model = model;
      this.actions = actions;
      this.hits = [];
    }
    press(x) {
      if (x > 650) {
        this.actions.boost();
        return true;
      }
      return false;
    }
  }
  const context = {
    StateDecoder,
    cloudSocketPath,
    cloudTarget,
    landscapeViewport,
    ResultHold,
    resultShareMessage: (state) => ({ title: "成绩 " + state.results[0].score }),
    centeredSharePreview: () => "wxfile://preview.jpg",
    EntryGuide,
    GUIDE_KEY,
    TutorialScene: class {
      constructor(model, dismiss) {
        tutorial = { model, dismiss };
      }
      press() {
        return false;
      }
    },
    __ROVER_BUILD__: "test-build",
    exports: {},
    ...types,
    skillView,
    FrameMetrics,
    wx,
    GameGlobal: { roverWarmup: { endpoint: "wss://cb.chenmin.org/ws", join: (action) => action(), reconcile() {} } },
    setTimeout: (callback, delay) => {
      timers.set(++timerId, { callback, delay });
      return timerId;
    },
    clearTimeout: (id) => timers.delete(id),
    canvas: {},
    Date: { now: () => now },
    console: { info() {}, warn() {}, error() {} },
    WeChatSounds: class {
      enabled = true;
      unlock() {}
      update() {}
      setActive() {}
      toggle() {
        this.enabled = !this.enabled;
      }
      get diagnostics() {
        return {};
      }
    },
    CartoonPanel: Panel,
    World: class {
      resetStateBaseline() {}
      resetMotion() {}
      pickupFeedback() {}
      inputCommand(x) {
        return { type: "input", ...x };
      }
    },
    Phaser: {
      CANVAS: 1,
      VERSION: "test",
      Scale: { NONE: 0 },
      Core: { Events: { POST_RENDER: "post" } },
      Game: class {
        constructor() {
          this.isBooted = true;
          this.events = { on: (_e, f) => (post = f) };
          this.renderer = { type: 1, resize() {} };
          this.scale = { width: 844, height: 390, resize(w, h) { this.width = w; this.height = h; } };
        }
      },
    },
  };
  vm.createContext(context);
  vm.runInContext(compiled, context);
  const deliver = (message) =>
    sockets[0].handlers.message({ data: JSON.stringify(message) });
  if (connectOnStart) {
    panel.actions.connect();
    sockets[0].handlers.open();
    deliver({
      type: "welcome",
      id: "me",
      token: "test",
      roomId: "1",
      role: "player",
    });
    deliver({
      type: "state",
      phase: "playing",
      remaining: 100,
      players: [{ id: "me", name: "我", cooldown: 0, stun: 0, boost: 0 }],
      stations: [],
      batteries: [],
    });
  }
  const touch = (kind, id, x, y = 220) =>
    events[kind]({
      changedTouches: [{ identifier: id, clientX: x, clientY: y }],
    });
  return {
    touch,
    events,
    context,
    sent,
    deliver,
    actions: panel.actions,
    tutorial,
    open: () => sockets[0].handlers.open(),
    runNextTimer() {
      const [id, timer] = [...timers].sort((a, b) => a[1].delay - b[1].delay)[0];
      timers.delete(id);
      timer.callback();
    },
    storage,
    tick() {
      now += 50;
      post();
    },
    get model() {
      return panel.model();
    },
  };
}
test("opening page shows a dismissible guide and starts the existing profile flow", () => {
  const h = harness({ connectOnStart: false });
  assert.equal(h.model.openingScreen, true);
  h.actions.showOpeningGuide();
  assert.equal(h.tutorial.model().visible, true);
  assert.equal(h.tutorial.model().canClose, true);
  h.tutorial.dismiss();
  assert.equal(h.tutorial.model().visible, false);
  assert.equal(h.model.openingScreen, true);
  h.actions.startGame();
  assert.equal(h.model.openingScreen, false);
  assert.equal(h.sent.length, 0);
});
test("valid friend invites bypass the opening screen on launch and resume", () => {
  const query = { roverRoom: "000015", roverServer: "cloudbase" };
  assert.equal(harness({ launchQuery: query, connectOnStart: false }).model.openingScreen, false);
  const h = harness({ connectOnStart: false });
  h.events.Show({ query: { roverRoom: "000015" } });
  assert.equal(h.model.openingScreen, true);
  h.events.Show({ query });
  assert.equal(h.model.openingScreen, false);
});
test("a stale connection is retried with the same player token", () => {
  const h = harness({ connectOnStart: false, savedToken: "resume-token" });
  h.actions.connect();
  h.open();
  h.deliver({ type: "error", message: "Guest already connected; close the other tab first" });
  assert.match(h.model.status, /重连/);
  h.runNextTimer();
  assert.deepEqual(h.sent.map((message) => message.token), ["resume-token", "resume-token"]);
  h.deliver({ type: "welcome", id: "me", token: "resume-token", roomId: "000015", role: "player" });
  assert.equal(h.model.roomId, "000015");
  assert.equal(h.model.notice, "");
});
test("a live competing connection stops after bounded retries and keeps the player token", () => {
  const h = harness({ connectOnStart: false, savedToken: "resume-token" });
  h.actions.connect();
  h.open();
  const error = { type: "error", message: "Guest already connected; close the other tab first" };
  for (let i = 0; i < 3; i++) {
    h.deliver(error);
    h.runNextTimer();
  }
  h.deliver(error);
  assert.equal(h.sent.filter((message) => message.type === "join").length, 4);
  assert.match(h.model.notice, /关闭另一个游戏窗口/);
  assert.ok([...h.storage.values()].includes("resume-token"));
});
test("boost finger release keeps driving owner and movement; a held third finger cannot steal it", () => {
  const h = harness();
  h.touch("TouchStart", 1, 120);
  h.touch("TouchMove", 1, 158);
  h.touch("TouchStart", 2, 740);
  h.tick();
  assert.equal(h.sent.filter((m) => m.type === "input").at(-1).boost, true);
  assert.equal(h.sent.filter((m) => m.type === "input").at(-1).x, 1);
  h.touch("TouchEnd", 2, 740);
  h.tick();
  assert.equal(h.sent.filter((m) => m.type === "input").at(-1).x, 1);
  h.touch("TouchStart", 3, 240);
  h.touch("TouchEnd", 1, 158);
  h.touch("TouchMove", 3, 280);
  h.tick();
  assert.equal(h.sent.filter((m) => m.type === "input").at(-1).x, 0);
});
test("canceling a boost finger discards dash but does not cancel driving finger", () => {
  const h = harness();
  h.touch("TouchStart", 1, 120);
  h.touch("TouchMove", 1, 158);
  h.touch("TouchStart", 2, 740);
  h.touch("TouchCancel", 2, 740);
  h.tick();
  assert.equal(h.sent.filter((m) => m.type === "input").at(-1).x, 1);
  assert.equal(h.sent.filter((m) => m.type === "input").at(-1).boost, false);
});
test("driver parks on hide, spectator never sends controls on hide or fold", () => {
  const h = harness();
  h.touch("TouchStart", 1, 120);
  h.touch("TouchMove", 1, 158);
  h.events.Hide();
  assert.deepEqual(h.sent.at(-1), { type: "input", x: 0, y: 0, boost: false });
  h.tick();
  assert.equal(h.context.GameGlobal.roverSpike.controls.owner, null);
  h.events.Show();
  h.deliver({
    type: "welcome",
    id: "",
    token: "test",
    roomId: "1",
    role: "spectator",
  });
  h.deliver({
    type: "state",
    phase: "playing",
    remaining: 90,
    players: [],
    stations: [],
    batteries: [],
  });
  h.touch("TouchStart", 1, 120);
  h.sent.length = 0;
  h.context.wx.getWindowInfo = () => ({ windowWidth: 1080, windowHeight: 760 });
  h.events.WindowResize();
  h.events.TouchCancel({ changedTouches: [] });
  h.events.Hide();
  h.events.Show();
  h.tick();
  assert.equal(h.sent.filter(m => m.type === "input").length, 0);
  assert.equal(h.context.GameGlobal.roverSpike.controls.owner, null);
});
test("no late drive commands between leaving and the directory welcome; rejoining restores controls", () => {
  const h = harness();
  h.touch("TouchStart", 1, 120);
  h.touch("TouchMove", 1, 158);
  h.tick();
  assert.equal(h.sent.filter(m => m.type === "input").at(-1).x, 1);
  h.actions.leave();
  const afterLeave = h.sent.length;
  h.tick();
  h.events.Hide();
  h.events.Show();
  h.events.KeyDown({ code: "KeyD" });
  assert.ok(!h.sent.slice(afterLeave).some(m => m.type === "input"));
  h.deliver({ type: "welcome", id: "", roomId: null, role: "directory", token: "test" });
  h.deliver({ type: "welcome", id: "me", roomId: "2", role: "player", token: "test" });
  const state = { type: "state", phase: "playing", roomId: "2", players: [], stations: [], batteries: [] };
  h.deliver(state);
  h.tick();
  assert.ok(!h.sent.slice(afterLeave).some(m => m.type === "input"));
  h.deliver({ ...state, players: [{ id: "me", connected: true }] });
  h.events.KeyDown({ code: "KeyD" });
  assert.equal(h.sent.at(-1).x, 1);
});
test("a driving player parks on a fold and can drive again after the resize", () => {
  const h = harness();
  h.events.KeyDown({ code: "KeyD" });
  assert.equal(h.sent.at(-1).x, 1);
  h.context.wx.getWindowInfo = () => ({ windowWidth: 1080, windowHeight: 760 });
  h.events.WindowResize();
  assert.deepEqual(h.sent.at(-1), { type: "input", x: 0, y: 0, boost: false });
  h.events.KeyDown({ code: "KeyA" });
  assert.equal(h.sent.at(-1).x, -1);
});
test("room permission notice is localized and expires without hiding a later notice", () => {
  const h = harness();
  const denied = { type: "error", message: "Only room players can perform this action" };
  h.deliver(denied);
  assert.equal(h.model.notice, "只有本房间的参赛车手才能操作");
  for (let i = 0; i < 60; i++) h.tick();
  assert.equal(h.model.notice, "");
  h.deliver(denied);
  h.deliver({ type: "error", message: "请稍后重试" });
  for (let i = 0; i < 60; i++) h.tick();
  assert.equal(h.model.notice, "请稍后重试");
});
test("held boost persists and its own release stops without canceling joystick", () => {
  const h = harness();
  h.deliver({
    type: "state",
    phase: "playing",
    remaining: 100,
    players: [
      {
        id: "me",
        name: "我",
        energy: 1,
        boostHeld: false,
        cooldown: 0,
        stun: 0,
        boost: 0,
      },
    ],
    stations: [],
    batteries: [],
  });
  h.touch("TouchStart", 1, 120);
  h.touch("TouchMove", 1, 158);
  h.touch("TouchStart", 2, 740);
  h.tick();
  h.tick();
  assert.equal(h.sent.filter((m) => m.type === "input").at(-1).boost, true);
  h.touch("TouchEnd", 2, 740);
  h.tick();
  const command = h.sent.filter((m) => m.type === "input").at(-1);
  assert.equal(command.boost, false);
  assert.equal(command.x, 1);
});

test("PC keys drive and hold space while mouse joystick stays available", () => {
  const h = harness();
  h.deliver({
    type: "state",
    phase: "playing",
    remaining: 100,
    players: [
      { id: "me", energy: 1, boostHeld: false, cooldown: 0, stun: 0, boost: 0 },
    ],
    stations: [],
    batteries: [],
  });
  h.events.KeyDown({ code: "KeyD", key: "d" });
  h.events.KeyDown({ code: "Space", key: " " });
  h.tick();
  h.tick();
  let m = h.sent.filter((m) => m.type === "input").at(-1);
  assert.equal(m.x, 1);
  assert.equal(m.boost, true);
  h.events.KeyUp({ code: "Space", key: " " });
  h.tick();
  m = h.sent.filter((m) => m.type === "input").at(-1);
  assert.equal(m.boost, false);
  assert.equal(m.x, 1);
  h.events.Hide();
  h.events.Show();
  h.tick();
  m = h.sent.filter((m) => m.type === "input").at(-1);
  assert.equal(m.x, 0);
  assert.equal(m.boost, false);
});

test("capsule share includes the room and server only in the room lobby", () => {
  const h = harness();
  assert.equal(h.events.ShareAppMessage().query, undefined);
  h.deliver({
    type: "welcome", id: "me", token: "test", roomId: "000015", role: "player",
  });
  h.deliver({
    type: "state", phase: "lobby", roomId: "000015", roomCode: "000015",
    players: [], stations: [], batteries: [],
  });
  const card = h.events.ShareAppMessage();
  assert.equal(card.title, "房间 000015 · 腾讯云服务器");
  assert.equal(card.query, "roverRoom=000015&roverServer=cloudbase");
  assert.equal(card.imageUrl, "wxfile://preview.jpg");
});

test("the score can be shared after the server returns to the room", () => {
  const h = harness();
  const base = { type: "state", roomId: "1", roundId: 1, players: [], stations: [], batteries: [] };
  h.deliver({ ...base, phase: "finished", results: [{ id: "me", score: 20 }] });
  h.deliver({ ...base, phase: "lobby" });
  assert.equal(h.model.state.phase, "finished");
  assert.equal(h.events.ShareAppMessage().title, "成绩 20");

  h.actions.again();
  assert.equal(h.model.state.phase, "lobby");
  assert.ok(!h.sent.some((message) => message.type === "again"));
});

test("mini-game negotiates v2, shares decoder and heartbeat keeps lobby alive", () => {
  const h = harness();
  const fixture = JSON.parse(
    fs.readFileSync(
      new URL(
        "../../client/tests/fixtures/network-state.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.equal(h.sent.find((m) => m.type === "join").protocolVersion, 2);
  h.deliver({
    type: "welcome",
    id: "1",
    token: "v2",
    roomId: "000001",
    role: "player",
    protocolVersion: 2,
  });
  const f = structuredClone(fixture[0].message);
  f.frame.phase = "lobby";
  h.deliver(f);
  for (let i = 1; i <= 20; i++) {
    for (let t = 0; t < 20; t++) h.tick();
    h.deliver({
      v: 2,
      type: "state_heartbeat",
      roomId: f.roomId,
      roundId: f.roundId,
      epoch: f.epoch,
      seq: i,
      baseSeq: i - 1,
      metadataVer: f.metadataVer,
      clock: { serverTime: i, remaining: 100000 },
    });
  }
  assert.equal(h.model.state.phase, "lobby");
  assert.equal(h.model.state.serverTime, 20);
  const gap = { ...fixture[1].message, seq: 24, baseSeq: 23 };
  h.deliver(gap);
  h.deliver(gap);
  assert.equal(h.sent.filter((m) => m.type === "request_full").length, 1);
});

test("new-epoch phase reset releases held keyboard controls before replacing state", () => {
  const h = harness();
  const rows = JSON.parse(
    fs.readFileSync(
      new URL(
        "../../client/tests/fixtures/network-state.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  h.deliver({
    type: "welcome",
    id: "1",
    token: "v2",
    roomId: "000001",
    role: "player",
    protocolVersion: 2,
  });
  const f = structuredClone(rows[0].message);
  h.deliver(f);
  h.events.KeyDown({ code: "KeyD", key: "d" });
  h.events.KeyDown({ code: "Space", key: " " });
  h.tick();
  assert.equal(h.sent.filter((m) => m.type === "input").at(-1).boost, true);
  const lobby = structuredClone(f);
  lobby.epoch = "reset-lobby";
  lobby.cause = "phase_reset";
  lobby.frame.phase = "lobby";
  h.deliver(lobby);
  const next = structuredClone(f);
  next.epoch = "next-match";
  next.roundId = 2;
  next.cause = "phase_reset";
  h.deliver(next);
  h.tick();
  const input = h.sent.filter((m) => m.type === "input").at(-1);
  assert.equal(input.x, 0);
  assert.equal(input.boost, false);
});
