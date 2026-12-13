import { cloudSocketPath, cloudTarget } from "./cloud";
import type { startWeChatWarmup } from "./health";
import { StateDecoder } from "../../client/src/state-codec";
import { EntryGuide, GUIDE_KEY } from "../../client/src/onboarding";
import { TutorialScene } from "./guide";
import { installCanvasDensity } from "./density";
import { landscapeViewport } from "./viewport";
import Phaser from "phaser";
import { WeChatSounds } from "./audio";
import { RecycleEffects } from "./recycle-effects";
import { CartoonPanel, type EntryMode } from "./panel";
import { resultShareMessage } from "./result-share";
import { ResultHold } from "./result-hold";
import { centeredSharePreview } from "./share-preview";
import { skillView } from "../../client/src/presentation";
import { World } from "../../client/src/world";
import { FrameMetrics, type FrameSample } from "../../client/src/performance";
import {
  pickupCount,
  FloatingJoystick,
  COLORS,
  normalize,
  type RoomSummary,
  type State,
} from "../../client/src/types";
declare const __ROVER_BUILD__: string;
declare const wx: any;
declare const GameGlobal: any;
declare const canvas: HTMLCanvasElement;
const windowInfo = () =>
  wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
const info = windowInfo();
const platform = wx.getDeviceInfo?.()?.platform || info.platform || "";
const readCapsuleBottom = () => wx.getMenuButtonBoundingClientRect?.().bottom || 0;
let viewport = landscapeViewport(info, readCapsuleBottom()) ?? {
  width: info.windowWidth, height: info.windowHeight,
  left: 24, right: 24, top: 8, capsuleBottom: 0,
};

// A separate client keeps all outcomes authoritative on the unchanged Skynet server.
const warmup: ReturnType<typeof startWeChatWarmup> = GameGlobal.roverWarmup;
const socketEndpoint = () => warmup.endpoint
  ? warmup.endpoint + "?wechat=1"
  : `${cloudTarget.config.env}/${cloudTarget.service}${cloudSocketPath}`;
let name =
  wx.getStorageSync("rover.name") ||
  wx.getStorageSync("rover.spike.name") ||
  "微信车手";
let color = COLORS.includes(wx.getStorageSync("rover.color"))
  ? wx.getStorageSync("rover.color")
  : COLORS[0];
let spectator = false;
let leavingRoom = false;
let networkTimedOut = false;
let socket: any,
  connected = false,
  status = "点击连接，进入真实联机大厅";
let rooms: RoomSummary[] = [],
  state: State | null = null,
  self = "",
  roomId: string | null = null;
const resultHold = new ResultHold();
const displayState = () => resultHold.view(state, Date.now());
let openingPage: "home" | "guide" | null = "home";
let pendingEntry: EntryMode | undefined;
let panel: CartoonPanel,
  active = true,
  lastSnapshot = 0,
  rtt: number | null = null;
let ping: { id: number; at: number } | null = null,
  pingSeq = 0,
  nextPing = 0;
const pcKeys = new Set<string>();
let boostOwner: number | null = null;
let boost = false,
  lastInput = 0,
  uiKey = "",
  notice = "";
let reviewNotice = { text: "", expiresAt: 0 };
let noticeExpiresAt = Infinity;
const roomPermissionError = "Only room players can perform this action";
function showNotice(message: string) {
  noticeExpiresAt = Infinity;
  if (message === roomPermissionError) {
    notice = "只有本房间的参赛车手才能操作";
    noticeExpiresAt = Date.now() + 3000;
    return;
  }
  if (message === "用户名称不合规，请修改后重试" || message.startsWith("审核暂时不可用")) {
    notice = "";
    reviewNotice = { text: message, expiresAt: Date.now() + 5000 };
  } else {
    notice = message;
  }
}
const inviteServer = () => warmup.endpoint ? "cloudbase" : "wechat";
const serverLabel = (server: ReturnType<typeof inviteServer>) =>
  server === "cloudbase" ? "腾讯云服务器" : "微信云服务器";
function shareMessage() {
  const shown = displayState();
  if (shown?.phase === "finished")
    return resultShareMessage(shown, self, () => wx.createCanvas());
  const imageUrl = centeredSharePreview(canvas, () => wx.createCanvas());
  if (!roomId || state?.phase !== "lobby") return { title: "来玩磁力小车", imageUrl };
  const server = inviteServer();
  return {
    title: `房间 ${state.roomCode ?? roomId} · ${serverLabel(server)}`,
    query: `roverRoom=${encodeURIComponent(roomId)}&roverServer=${server}`,
    imageUrl,
  };
}
let roomInvite: { roomId: string; server: "cloudbase" | "wechat" } | undefined;

function joinInvitedRoom() {
  if (!connected || !roomInvite) return;
  if (roomInvite.server !== inviteServer()) {
    showNotice(`受邀房间在${serverLabel(roomInvite.server)}，请切换服务器后进入`);
    return;
  }
  if (roomId && roomId !== roomInvite.roomId) {
    showNotice("退出当前房间后即可加入受邀房间");
    return;
  }
  const target = roomInvite.roomId;
  roomInvite = undefined;
  notice = "";
  if (target !== roomId) send({ type: "join_room", roomId: target });
}

function receiveRoomInvite(query?: Record<string, string>) {
  if (!query || !/^\d{6,}$/.test(query.roverRoom ?? "")) return;
  const server = query.roverServer;
  if (server !== "wechat" && server !== "cloudbase") return;
  pendingEntry = undefined;
  openingPage = null;
  roomInvite = { roomId: query.roverRoom, server };
  joinInvitedRoom();
}
const entryGuide = new EntryGuide(wx.getStorageSync(GUIDE_KEY) === "yes", () =>
  wx.setStorageSync(GUIDE_KEY, "yes"),
);
const tutorial = new TutorialScene(
  () => {
    if (openingPage === "guide") return { visible: active, canClose: true, seconds: 0, fromOpening: true };
    const guide = entryGuide.view(Date.now());
    const shown = displayState();
    const lobby = active && shown?.phase === "lobby" && !spectator ? shown : null;
    return {
      ...guide,
      visible: Boolean(lobby) && guide.visible,
      ready: lobby?.players.find((p) => p.id === self)?.readyIn,
    };
  },
  () => {
    if (openingPage === "guide") openingPage = "home";
    else entryGuide.close(Date.now());
  },
  () => viewport,
);
const sounds = new WeChatSounds(wx);
console.info(
  "[rover] audio backend: wx.createInnerAudioContext (first touch unlocks)",
);
const frames = new FrameMetrics();
let frameSample: FrameSample | null = null;
let scenePeakMs = 0,
  measuredScenePeakMs = 0;
const joystick = new FloatingJoystick();
let recycleEffects: RecycleEffects | undefined;
const world = new (class extends World {
  preload() {
    console.info("[rover] build", __ROVER_BUILD__);
    this.load.on("loaderror", (file: any) =>
      console.error("[rover] asset failed", file.key, file.src),
    );
    this.preloadRoverAssets("art/cartoon/rover-v3");
    for (const color of COLORS) this.load.image("rover-menu-" + color.slice(1), "art/cartoon/rover-menu/" + color.slice(1) + ".png");
    this.preloadStationAssets("art/cartoon");
    this.preloadBatteryAssets("art/cartoon");
    this.load.image("chassis", "art/cartoon/rover-chassis.png");
    this.load.image("tire", "art/cartoon/rover-tire.png");
    this.load.image("rover", "art/cartoon/rover.png");
    this.load.image("battery", "art/cartoon/battery.png");
    this.load.image("station", "art/cartoon/station.png");
    this.load.image("island", "art/cartoon/island.png");
  }
  private nextVehicleLog = 0;
  private vehicleLogs = 0;
  create() {
    super.create();
    recycleEffects = new RecycleEffects(this, joystick);
  }
  update(time: number, delta: number) {
    const started = Date.now();
    super.update(time, delta);
    recycleEffects?.draw(active && started - lastSnapshot <= 1200, viewport, started, panel?.leaderboardBounds);
    if (
      this.state?.phase === "playing" &&
      time >= this.nextVehicleLog &&
      this.vehicleLogs < 12
    ) {
      this.nextVehicleLog = time + 3000;
      this.vehicleLogs++;
      console.info(
        "[rover] vehicle",
        JSON.stringify({ build: __ROVER_BUILD__, ...this.vehicleDiagnostics }),
      );
    }
    scenePeakMs = Math.max(scenePeakMs, Date.now() - started);
  }
})();

let lastBotRequest = -Infinity;
const playerActions = new Set(["ready", "start", "again", "add_bot", "remove_bot", "set_color"]);
function send(message: object) {
  if (!connected) return;
  const type = (message as { type: string }).type;
  if (playerActions.has(type) && (!roomId || !self || leavingRoom)) return;
  if (type === "add_bot" || type === "remove_bot") {
    if (Date.now() - lastBotRequest < 1000) return;
    lastBotRequest = Date.now();
  }
  const current = socket;
  current.send({
    data: JSON.stringify(message),
    fail: (e: any) => {
      if (pendingEntry && type === pendingEntry && socket === current) connectionLost();
      if (type === "leave_room" && socket === current && leavingRoom) {
        leavingRoom = false;
        rememberRoom();
      }
      console.warn("[rover] send", e.errMsg);
    },
  });
}
function drivingPlayer() {
  if (!connected || !roomId || !self || leavingRoom || seatCheck !== undefined || state?.phase !== "playing") return;
  return state.players.find(p => p.id === self && p.connected !== false);
}
function resetInput() {
  pcKeys.clear();
  if (!connected) networkTimedOut = false;
  sounds.setBoosting?.(false);
  joystick.reset();
  fieldTouches.clear();
  boost = false;
  boostOwner = null;
  world.resetMotion();
}
function stopDriving() {
  resetInput();
  if (drivingPlayer())
    send(world.inputCommand({ x: 0, y: 0, boost: false }));
}
let connectionAttempt = 0;
let joinTimeout: ReturnType<typeof setTimeout> | undefined;
let joinRetryTimer: ReturnType<typeof setTimeout> | undefined;
const joinRetryDelays = [500, 1000, 2000];
const duplicateConnection = "Guest already connected; close the other tab first";
type LastRoom = { roomId: string; endpoint: string; seenAt: number };
const lastRoomKey = "rover.lastRoom";
const reconnectDelays = [250, 750, 1500, 3000, 5000, 8000];
let lastRoom: LastRoom | undefined;
let seatCheck: ReturnType<typeof setTimeout> | undefined;
let coldRoom: LastRoom | undefined = wx.getStorageSync(lastRoomKey) || undefined;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let reconnectAttempts = 0;
let online = true;

function clearSeatCheck() {
  clearTimeout(seatCheck);
  seatCheck = undefined;
}
function rememberRoom() {
  if (!roomId || leavingRoom) return;
  const now = Date.now();
  if (lastRoom?.roomId === roomId && now - lastRoom.seenAt < 15000) return;
  lastRoom = { roomId, endpoint: socketEndpoint(), seenAt: now };
  wx.setStorageSync(lastRoomKey, lastRoom);
}
function clearReconnectTimer() {
  clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
}
function forgetRoom() {
  clearReconnectTimer();
  reconnectAttempts = 0;
  coldRoom = lastRoom = undefined;
  wx.removeStorageSync?.(lastRoomKey);
}
function scheduleReconnect() {
  if (!lastRoom || !active || !online || connected || joinTimeout !== undefined || reconnectTimer !== undefined) return;
  const delay = reconnectDelays[reconnectAttempts];
  if (delay === undefined || lastRoom.endpoint !== socketEndpoint()) {
    forgetRoom();
    status = "连接已关闭，点击连接重试";
    showNotice("未能恢复原房间，请重新连接。");
    return;
  }
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined;
    reconnectAttempts++;
    connect();
  }, delay);
}
function connectionLost() {
  pendingEntry = undefined;
  disconnect();
  if (lastRoom) {
    status = "连接中断，正在恢复原房间";
    scheduleReconnect();
  } else {
    status = "连接已关闭，点击连接重试";
    warmup.reconcile();
  }
}

function enterFromHome(mode: EntryMode) {
  if (openingPage !== "home" || pendingEntry || lastRoom || socket) return;
  coldRoom = undefined;
  openingPage = null;
  pendingEntry = mode;
  notice = "";
  warmup.join(() => {
    if (pendingEntry === mode) connect();
  });
}

function returnHome() {
  if (pendingEntry && connected) send({ type: "leave_room" });
  pendingEntry = undefined;
  forgetRoom();
  disconnect();
  openingPage = "home";
  notice = "";
  warmup.reconcile();
}

function disconnect() {
  connectionAttempt++;
  clearSeatCheck();
  clearTimeout(joinTimeout);
  joinTimeout = undefined;
  clearTimeout(joinRetryTimer);
  joinRetryTimer = undefined;
  resetInput();
  connected = false;
  leavingRoom = false;
  const previous = socket;
  socket = undefined;
  previous?.close({});
  state = null;
  resultHold.reset();
  world.state = null;
  recycleEffects?.reset();
  roomId = null;
  rooms = [];
  ping = null;
  rtt = null;
  lastSnapshot = 0;
  networkTimedOut = false;
}
function connect() {
  if (reviewingName) return;
  disconnect();
  status = "正在连接服务器";
  notice = "";
  uiKey = "";
  const attempt = connectionAttempt;
  const endpoint = socketEndpoint();
  function failed(error: { errMsg?: string; message?: string }) {
    if (attempt !== connectionAttempt) return;
    connectionLost();
    if (!lastRoom) status = "游戏服务连接失败，请稍后重试。";
    uiKey = "";
    console.warn("[rover] connect", error.errMsg || error.message);
  }
  joinTimeout = setTimeout(() => failed({ message: "Connection timed out" }), 20000);
  try {
    if (warmup.endpoint) {
      const current = wx.connectSocket({ url: endpoint, fail: failed });
      if (attempt === connectionAttempt) attachSocket(current, endpoint);
      else current.close({});
      return;
    }
    wx.cloud.connectContainer({ ...cloudTarget, path: cloudSocketPath }).then(({ socketTask }: any) => {
      if (attempt === connectionAttempt) attachSocket(socketTask, endpoint);
      else socketTask.close({});
    }).catch(failed);
  } catch (error) {
    failed(error as Error);
  }
}

function attachSocket(current: any, endpoint: string) {
  socket = current;
  const tokenKey = "rover.spike.token:" + endpoint;
  const savedToken = wx.getStorageSync(tokenKey) || undefined;
  const decoder = new StateDecoder();
  let negotiated = 1,
    welcomed = false,
    fullRequestedAt = -Infinity,
    retryIndex = 0;

  function loginFailed() {
    if (socket !== current) return;
    if (lastRoom) { connectionLost(); return; }
    pendingEntry = undefined;
    disconnect();
    showNotice("审核暂时不可用，请稍后重试");
    uiKey = "";
  }
  let requestedCode = false;
  function join(credentials: { token?: string; code?: string }) {
    current.send({ data: JSON.stringify({
      type: "join", protocolVersion: 2, name, color, ...credentials,
    }), fail: loginFailed });
  }
  current.onOpen(() => {
    if (socket !== current) return;
    status = "已连接，正在进入大厅";
    join({ token: savedToken });
  });
  current.onMessage((event: any) => {
    if (socket !== current) return;
    let data: any;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    const fullSnapshot = data.type === "state_full" || data.type === "state";
    let recovery = false;
    if (["state_full", "state_delta", "state_heartbeat"].includes(data.type)) {
      if (!welcomed || negotiated !== 2) return;
      const result = decoder.apply(data);
      if (result.status === "need_full") {
        const now = Date.now();
        if (now - fullRequestedAt >= 1000) {
          fullRequestedAt = now;
          send({ type: "request_full" });
        }
        return;
      }
      if (result.status !== "applied") return;
      recovery = result.mode !== "continuous";
      data = result.state;
    }
    if (data.type === "wechat_login_required" && !welcomed && !requestedCode) {
      requestedCode = true;
      wx.login({
        success: (result: { code?: string }) => {
          if (socket !== current) return;
          if (result.code) {
            join({ code: result.code });
          } else loginFailed();
        },
        fail: loginFailed,
      });
    } else if (data.type === "profile") {
      rememberProfile(data);
    } else if (data.type === "welcome") {
      clearSeatCheck();
      const initialWelcome = !welcomed;
      const recovering = !welcomed && lastRoom;
      negotiated = data.protocolVersion ?? 1;
      clearTimeout(joinTimeout);
      joinTimeout = undefined;
      clearTimeout(joinRetryTimer);
      joinRetryTimer = undefined;
      welcomed = true;
      connected = true;
      decoder.reset(typeof data.roomId === "string" ? data.roomId : undefined);
      rememberProfile(data);
      wx.setStorageSync(tokenKey, data.token);
      self = data.role === "player" ? data.id : "";
      roomId = data.roomId;
      leavingRoom = false;
      clearReconnectTimer();
      if (roomId) rememberRoom();
      else forgetRoom();
      lastSnapshot = Date.now();
      if (noticeExpiresAt !== Infinity) notice = "";
      if (recovering && !roomId) showNotice("原房间座位已释放，已返回大厅。");
      spectator = data.role === "spectator";
      entryGuide.enter(data.role === "player" ? roomId : null, Date.now());
      world.spectating = spectator;
      state = null;
      resultHold.reset();
      world.state = null;
      recycleEffects?.reset();
      world.self = self;
      resetInput();
      status = roomId ? "已进入房间" : "已连接 · 房间大厅";
      uiKey = "";
      console.info("[rover] admitted", { roomId, role: data.role });
      if (initialWelcome && !roomId && pendingEntry && !roomInvite) {
        joinTimeout = setTimeout(() => {
          if (socket === current && pendingEntry) {
            connectionLost();
            showNotice("进入房间超时，请重试");
          }
        }, 10000);
        send({ type: pendingEntry });
      } else {
        pendingEntry = undefined;
        joinInvitedRoom();
      }
    } else if (data.type === "rooms") {
      rooms = data.rooms || [];
      // The server assigns increasing numeric IDs, padded to at least six digits.
      rooms.sort((a, b) => Number(b.roomId) - Number(a.roomId));
      uiKey = "";
    } else if (data.type === "state") {
      if (!welcomed || (data.roomId && data.roomId !== roomId)) return;
      reconnectAttempts = 0;
      if (seatCheck !== undefined && fullSnapshot &&
          data.players.some((p: State["players"][number]) => p.id === self && p.connected !== false)) clearSeatCheck();
      if (state?.phase !== data.phase) resetInput();
      if (recovery) {
        world.resetStateBaseline(data);
        state = data;
        recycleEffects?.reset();
      }
      if (active) {
        sounds.update(state, data, self);
        if (!spectator) recycleEffects?.receive(state, data, self, Date.now());
      }
      const gained = pickupCount(state, data, self);
      if (gained) world.pickupFeedback(gained);
      resultHold.observe(data, Date.now());
      state = data;
      world.state = data;
      world.self = self;
      lastSnapshot = Date.now();
      rememberRoom();
    } else if (data.type === "pong" && ping && data.id === ping.id) {
      networkTimedOut = false;
      rtt = Date.now() - ping.at;
      ping = null;
    } else if (data.type === "error") {
      if (data.code === "ready_warning") return;
      if (data.message === roomPermissionError && drivingPlayer()) {
        // A delayed rejection can outlive the old room. Check the authoritative roster first.
        resetInput();
        seatCheck = setTimeout(() => {
          if (socket === current && !leavingRoom) connectionLost();
        }, 2000);
        if (negotiated === 2) send({ type: "request_full" });
      }
      if (!welcomed && (data.message === duplicateConnection || data.message === "Guest already connected")) {
        if (joinRetryTimer !== undefined) return;
        const delay = joinRetryDelays[retryIndex++];
        if (savedToken && !requestedCode && delay !== undefined) {
          status = "上一次连接正在释放，正在重连…";
          joinRetryTimer = setTimeout(() => {
            joinRetryTimer = undefined;
            if (socket === current && !welcomed) join({ token: savedToken });
          }, delay);
        } else {
          if (lastRoom) { connectionLost(); return; }
          pendingEntry = undefined;
          disconnect();
          showNotice("车手仍在线，请关闭另一个游戏窗口，或稍后重试");
        }
        return;
      }
      if (pendingEntry) {
        pendingEntry = undefined;
        clearTimeout(joinTimeout);
        joinTimeout = undefined;
        if (data.message === roomPermissionError || data.message === "Unknown action")
          data.message = "当前服务器暂未开放快捷入口，可在大厅选择房间";
        else if (data.message === "Room limit reached (32); join an existing room")
          data.message = "房间数量已达上限，请稍后重试";
      }
      if (!welcomed) {
        forgetRoom();
        disconnect();
      }
      if (typeof data.message === "string") showNotice(data.message);
      uiKey = "";
      console.warn("[rover] server", data.message);
    }
  });
  current.onError((e: any) => {
    if (socket === current) {
      if (lastRoom || pendingEntry) connectionLost();
      else if (!welcomed) {
        disconnect();
        status = "游戏服务连接失败，请稍后重试。";
      } else status = "网络错误：" + e.errMsg;
      console.error("[rover]", e.errMsg);
      uiKey = "";
    }
  });
  current.onClose(() => {
    if (socket !== current) return;
    socket = undefined;
    connectionLost();
    uiKey = "";
  });
}

function rememberProfile(profile: { name?: string; color?: string }) {
  if (profile.name) {
    name = profile.name;
    wx.setStorageSync("rover.name", name);
    wx.setStorageSync("rover.spike.name", name);
  }
  if (profile.color && COLORS.includes(profile.color)) {
    color = profile.color;
    wx.setStorageSync("rover.color", color);
  }
}
function editable(
  title: string,
  placeholderText: string,
  action: (value: string) => void,
) {
  wx.showModal({
    title,
    editable: true,
    placeholderText,
    success: (r: any) => {
      if (r.confirm && r.content?.trim()) action(r.content.trim());
    },
  });
}
let reviewingName = false;
async function reviewProfileName(nextName: string) {
  if (reviewingName || socket) return;
  reviewingName = true;
  reviewNotice = { text: "", expiresAt: 0 };
  const endpoint: string = warmup.endpoint;
  const path = "/wechat/nickname-review";
  const unavailable = "审核暂时不可用，请稍后重试";
  wx.showLoading({ title: "正在审核昵称", mask: true });
  try {
    const code = await new Promise<string>((resolve, reject) => wx.login({
      success: ({ code }: { code?: string }) => code ? resolve(code) : reject(),
      fail: reject,
    }));
    const header = { "Content-Type": "application/json" };
    const request = { method: "POST", timeout: 12000, data: { name: nextName, code } };
    const response: { statusCode: number; data: { status?: string; name?: string } } = endpoint
      ? await new Promise((resolve, reject) => wx.request({
        ...request,
        header,
        url: endpoint.replace(/^ws/, "http").replace(/\/ws(?:\?.*)?$/, path),
        success: resolve,
        fail: reject,
      }))
      : await wx.cloud.callContainer({
        ...request, path, config: cloudTarget.config,
        header: { ...header, "X-WX-SERVICE": cloudTarget.service },
      });
    if (warmup.endpoint !== endpoint || socket) return;
    const result = response.statusCode === 200 ? response.data : undefined;
    if (result?.status === "approved" && typeof result.name === "string") {
      name = result.name;
      wx.setStorageSync("rover.name", name);
    } else if (result?.status === "rejected") {
      showNotice("用户名称不合规，请修改后重试");
    } else if (result?.status === "invalid") {
      showNotice("昵称格式无效，请修改后重试");
    } else {
      showNotice(unavailable);
    }
  } catch {
    if (warmup.endpoint === endpoint && !socket) showNotice(unavailable);
  } finally {
    reviewingName = false;
    wx.hideLoading();
    uiKey = "";
  }
}
warmup.canSwitch = () => !connected && !lastRoom && joinTimeout === undefined;
warmup.onChange = () => {
  disconnect();
  status = "点击连接，进入真实联机大厅";
  notice = "";
  reviewNotice = { text: "", expiresAt: 0 };
  uiKey = "";
};
panel = new CartoonPanel(
  () => ({
    build: __ROVER_BUILD__,
    openingScreen: openingPage !== null,
    pendingEntry,
    connected,
    reconnectingRoom: !connected ? lastRoom?.roomId : undefined,
    selfVisual: world.predictedPlayer?.(),
    keyboardEnabled:
      typeof wx.onKeyDown === "function" &&
      /windows|mac|devtools/i.test(platform),
    status: warmup.failed ? warmup.message : status,
    warmingUp: !connected && warmup.waiting,
    retryWarmup: warmup.failed,
    showServerSwitch: warmup.showServerSwitch,
    cloudBaseSelected: !!warmup.endpoint,
    soundEnabled: sounds.enabled,
    name,
    color,
    rooms,
    state: displayState(),
    self,
    roomId,
    spectator,
    notice: Date.now() < noticeExpiresAt ? notice : "",
    reviewNotice: Date.now() < reviewNotice.expiresAt ? reviewNotice.text : "",
    rtt,
    networkTimedOut,
    speed: world.speed,
    recycleScoreScale: recycleEffects?.scoreScale(Date.now()),
    fps: frameSample?.fps ?? null,
    age: Date.now() - lastSnapshot,
  }),
  {
    quickMatch: () => enterFromHome("quick_match"),
    practiceAI: () => enterFromHome("practice_ai"),
    openProfile: () => { openingPage = null; },
    returnHome,
    showOpeningGuide: () => { openingPage = "guide"; },
    connect: () => {
      if (socket || reviewingName || lastRoom) return;
      openingPage = null;
      coldRoom = undefined;
      notice = "";
      status = "点击连接，进入真实联机大厅";
      const mode = pendingEntry;
      warmup.join(() => {
        if (pendingEntry === mode && openingPage === null) connect();
      });
    },
    selectServer: (cloudBase) => warmup.select(cloudBase),
    backToProfile: () => {
      forgetRoom();
      disconnect();
      warmup.reconcile();
      status = "请选择车手和颜色";
      notice = "";
    },
    showGuide: () => entryGuide.show(Date.now()),
    toggleSound: () => sounds.toggle(),
    rename: () =>
      editable("车手昵称", name, (value) => {
        const nextName = [...value].slice(0, 16).join("");
        if (connected) send({ type: "set_name", name: nextName });
        else void reviewProfileName(nextName);
      }),
    color: (value) => {
      color = value;
      wx.setStorageSync("rover.color", color);
    },
    send,
    again: () => {
      resultHold.dismiss();
      if (state?.phase === "finished") send({ type: "again" });
    },
    leave: () => {
      if (!connected || !roomId || leavingRoom) return;
      leavingRoom = true;
      clearSeatCheck();
      forgetRoom();
      resultHold.dismiss();
      resetInput();
      send({ type: "leave_room" });
    },
    boost: () => {
      const driver = drivingPlayer();
      if (driver && state && skillView(world.predictedPlayer?.() ?? driver, 0, state).ready) {
        boost = true;
        flushControls();
      }
    },
    joinCode: () =>
      editable("加入朋友的房间", "输入房间码", (value) =>
        send({
          type: "join_room",
          roomId: rooms.find((r) => r.roomCode === value)?.roomId ?? value,
        }),
      ),
    shareRoom: () => {
      if (!roomId || state?.phase !== "lobby") return;
      if (typeof wx.shareAppMessage !== "function") {
        showNotice("当前微信版本无法分享");
        return;
      }
      wx.shareAppMessage(shareMessage());
    },
    shareResult: () => {
      if (displayState()?.phase !== "finished") return;
      const message = shareMessage();
      if (typeof wx.shareAppMessage !== "function" || !message.imageUrl) {
        showNotice("暂时无法分享成绩图，请稍后重试");
        return;
      }
      wx.shareAppMessage(message);
    },
  },
  joystick,
  () => viewport,
);
// Network cadence is independent of display cadence. UI never creates score/position state.
function controlState() {
  const axis = (positive: string[], negative: string[]) =>
    Number(positive.some((k) => pcKeys.has(k))) -
    Number(negative.some((k) => pcKeys.has(k)));
  return normalize(
    joystick.value.x + axis(["KeyD", "ArrowRight"], ["KeyA", "ArrowLeft"]),
    joystick.value.y + axis(["KeyS", "ArrowDown"], ["KeyW", "ArrowUp"]),
  );
}
function flushControls() {
  if (!active) return;
  const driver = drivingPlayer();
  if (!driver) return;
  const stunned = driver.stun > 0;
  send(
    world.inputCommand({
      ...(stunned ? { x: 0, y: 0 } : controlState()),
      boost: !stunned && (boost || pcKeys.has("Space")),
    }),
  );
  return driver;
}
const keyCode = (e: any) =>
  e.code ||
  (
    { w: "KeyW", a: "KeyA", s: "KeyS", d: "KeyD", " ": "Space" } as Record<
      string,
      string
    >
  )[String(e.key).toLowerCase()] ||
  e.key;
wx.onKeyDown?.((e: any) => {
  if (!active || !drivingPlayer()) return;
  const code = keyCode(e);
  if (
    ![
      "KeyW",
      "KeyA",
      "KeyS",
      "KeyD",
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "Space",
    ].includes(code)
  )
    return;
  sounds.unlock();
  pcKeys.add(code);
  flushControls();
});
wx.onKeyUp?.((e: any) => {
  pcKeys.delete(keyCode(e));
  flushControls();
});
function networkTick() {
  const now = Date.now();
  if (coldRoom && active && !warmup.restoringServer) {
    const saved = coldRoom;
    coldRoom = undefined;
    const sameDestination = !roomInvite || (roomInvite.roomId === saved.roomId && roomInvite.server === inviteServer());
    if (sameDestination && !socket && !connected && saved.endpoint === socketEndpoint() &&
        typeof saved.roomId === "string" && now >= saved.seenAt && now - saved.seenAt < 120000 &&
        wx.getStorageSync("rover.spike.token:" + saved.endpoint)) {
      lastRoom = saved;
      roomInvite = undefined;
      openingPage = null;
      scheduleReconnect();
    } else forgetRoom();
  }
  if (active && connected && roomId && !leavingRoom && now - lastSnapshot > 12000) {
    connectionLost();
    return;
  }
  if (active && now - lastInput >= 50) {
    lastInput = now;
    const driver = flushControls();
    if (driver && driver.energy === undefined) boost = false;
  }
  if (
    connected &&
    active &&
    now > nextPing &&
    (!ping || now - ping.at > 5000)
  ) {
    if (ping && now - ping.at > 5000) networkTimedOut = true;
    ping = { id: ++pingSeq, at: now };
    send({ type: "ping", id: ping.id });
    nextPing = now + 2000;
  }
  if (lastSnapshot && now - lastSnapshot > 5000) {
    rtt = null;
    networkTimedOut = true;
  }
}
let lastTouch: { x: number; y: number; hit: boolean } | null = null;
const fieldTouches = new Set<number>();
wx.onTouchStart((event: any) => {
  sounds.unlock();
  for (const t of event.changedTouches) {
    const x = t.clientX,
      y = t.clientY;
    if (tutorial.press(x, y)) continue;
    const hit = panel?.press(x, y) ?? false;
    lastTouch = { x, y, hit };
    if (hit) {
      if (boost && boostOwner === null) boostOwner = t.identifier;
      continue;
    }
    if (active && drivingPlayer()) {
      fieldTouches.add(t.identifier);
      if (fieldTouches.size === 1) joystick.start(t.identifier, x, y);
    }
  }
});
wx.onTouchMove((event: any) => {
  for (const t of event.changedTouches)
    joystick.move(t.identifier, t.clientX, t.clientY);
});
wx.onTouchEnd((event: any) => {
  for (const t of event.changedTouches) {
    if (t.identifier === boostOwner) {
      boost = false;
      boostOwner = null;
    }
    fieldTouches.delete(t.identifier);
    if (joystick.end(t.identifier)) flushControls();
  }
});
wx.onTouchCancel((event: any) => {
  if (!event?.changedTouches?.length) {
    stopDriving();
    return;
  }
  boost = false;
  boostOwner = null;
  for (const t of event.changedTouches) {
    fieldTouches.delete(t.identifier);
    if (joystick.end(t.identifier) && drivingPlayer())
      send(world.inputCommand({ x: 0, y: 0, boost: false }));
  }
});
let viewportChecks: ReturnType<typeof setTimeout>[] = [];
wx.onHide(() => {
  viewportChecks.forEach(clearTimeout);
  stopDriving();
  active = false;
  clearReconnectTimer();
  if (lastRoom && !connected && joinTimeout !== undefined) disconnect();
  recycleEffects?.reset();
  sounds.setActive(false);
  rtt = null;
  ping = null;
  frames.reset();
  frameSample = null;
});
wx.onShareAppMessage?.(shareMessage);
wx.showShareMenu?.({});
receiveRoomInvite(wx.getLaunchOptionsSync?.()?.query);
let canvasRatio = 1;
const game = new Phaser.Game({
  type: Phaser.CANVAS,
  canvas,
  customEnvironment: true,
  parent: null,
  width: info.windowWidth,
  height: info.windowHeight,
  backgroundColor: "#86bed6",
  // Audio uses wx.createInnerAudioContext; keep the browser audio manager off.
  audio: { noAudio: true },
  input: { keyboard: false, mouse: false, touch: false, gamepad: false },
  loader: { imageLoadType: "HTMLImageElement" },
  scale: { mode: Phaser.Scale.NONE },
  scene: [world, panel, tutorial],
  callbacks: {
    postBoot: (g) => {
      canvasRatio = installCanvasDensity(g, canvas, { ...info, platform });
      g.scene.start("panel");
      g.scene.start("tutorial");
    },
  },
});
game.events.on(Phaser.Core.Events.POST_RENDER, () => {
  networkTick();
  const visual = world.predictedPlayer?.();
  sounds.setBoosting?.(
    active &&
      !spectator &&
      state?.phase === "playing" &&
      !!visual &&
      (((boost || pcKeys.has("Space")) && visual.boost > 0) || ((visual.boostSpeed ?? 1) > 1.02 && Math.hypot(visual.ix ?? 0, visual.iy ?? 0) > .1)) &&
      visual.stun <= 0 &&
      Date.now() - lastSnapshot < 500,
    1 - 0.2 * (visual?.cargo ?? 0) / 20,
    visual?.boostSpeed !== undefined ? Math.max(0, Math.min(1, (visual.boostSpeed-1) / Math.max(.01, (state?.boostMultiplier ?? 1.5)*(state?.boostTopFactor ?? 1)-1))) : undefined,
  );
  if (!active) return;
  const sample = frames.record(Date.now());
  if (sample) {
    frameSample = sample;
    measuredScenePeakMs = scenePeakMs;
    scenePeakMs = 0;
  }
});
function syncViewport() {
  if (!active || !game.isBooted) return;
  const next = landscapeViewport(windowInfo(), readCapsuleBottom(), viewport);
  if (!next) return;
  const layoutChanged = Object.keys(next).some((key) =>
    next[key as keyof typeof next] !== viewport[key as keyof typeof next]);
  viewport = next;
  if (game.scale.width !== next.width || game.scale.height !== next.height) {
    stopDriving();
    game.scale.resize(next.width, next.height);
  }
  if (canvas.width !== Math.round(next.width * canvasRatio) ||
      canvas.height !== Math.round(next.height * canvasRatio)) {
    game.renderer.resize(next.width, next.height);
  }
  if (layoutChanged) panel.invalidate();
}
function refreshViewport() {
  viewportChecks.forEach(clearTimeout);
  syncViewport();
  viewportChecks = [120, 450].map((delay) => setTimeout(syncViewport, delay));
}
wx.onWindowResize?.(refreshViewport);
wx.onShow((options: { query?: Record<string, string> }) => {
  if (!active && connected && roomId) lastSnapshot = Date.now();
  active = true;
  sounds.setActive(true);
  world.resetMotion();
  refreshViewport();
  if (connected) send({ type: "rooms" });
  receiveRoomInvite(options?.query);
  scheduleReconnect();
});
wx.onNetworkStatusChange?.(({ isConnected }: { isConnected: boolean }) => {
  online = isConnected;
  if (online) scheduleReconnect();
  else {
    clearReconnectTimer();
    if (lastRoom && (connected || joinTimeout !== undefined)) connectionLost();
  }
});
// Read-only diagnostics for the developer console, no score/position mutation hooks.
Object.defineProperty(GameGlobal, "roverSpike", {
  configurable: true,
  get: () => ({
    build: __ROVER_BUILD__,
    endpoint: socketEndpoint(),
    cloudBaseAvailable: warmup.cloudBaseAvailable,
    connected,
    openingPage,
    display: {
      platform,
      ratio: canvasRatio,
      logicalWidth: game.scale.width,
      logicalHeight: game.scale.height,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
    },
    audio: sounds.diagnostics,
    visuals: world.vehicleDiagnostics,
    status,
    lastTouch,
    hitAreas: panel?.hits.map(({ action, ...hit }) => hit),
    roomId,
    phase: state?.phase,
    self,
    players: state?.players.map((p) => ({
      id: p.id,
      name: p.name,
      x: p.x,
      y: p.y,
      cargo: p.cargo,
      score: p.score,
    })),
    rtt,
    phaser: Phaser.VERSION,
    renderer: game.renderer?.type,
    controls: {
      owner: joystick.owner,
      origin: joystick.origin,
      value: joystick.value,
    },
    frameSample,
    scenePeakMs: measuredScenePeakMs,
    snapshotsFresh: Date.now() - lastSnapshot < 1000,
  }),
});
