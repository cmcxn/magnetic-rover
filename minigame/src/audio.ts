import { pickupCount, type State } from "../../client/src/types";
import { CARGO_CAPACITY, recycleCue } from "./recycle-feedback";
const names = [
  "pickup",
  "boost",
  "hit",
  "deposit",
  "deposit-medium",
  "deposit-full",
  "cargo-full",
  "countdown",
  "result",
] as const;
type Sound = (typeof names)[number];
/** WeChat native playback; independent of Phaser's browser-only sound manager. */
export class WeChatSounds {
  enabled: boolean;
  private active = true;
  private unlocked = false;
  private contexts = new Map<Sound, any>();
  private last = new Map<Sound, number>();
  private error = "";
  private played = 0;
  private lastPlayed = "";
  constructor(
    private api: any,
    private now: () => number = () => Date.now(),
  ) {
    this.enabled = api.getStorageSync("rover.sound") !== "off";
  }
  unlock() {
    this.unlocked = true;
    if (!this.enabled || this.contexts.size) return;
    if (!this.api.createInnerAudioContext) {
      this.error = "当前环境不支持微信音频接口";
      return;
    }
    try {
      for (const name of names) {
        const audio = this.api.createInnerAudioContext();
        audio.autoplay = false;
        audio.loop = false;
        audio.obeyMuteSwitch = false;
        audio.volume = name === "boost" ? 0.7 : name === "pickup" ? 0.25 : 0.24;
        audio.onError?.((e: any) => {
          this.error = `${name}: ${e.errMsg || e.errCode || "播放失败"}`;
          console.warn("[rover] audio", this.error);
        });
        audio.onPlay?.(() => {
          this.played++;
          this.lastPlayed = name;
          if (this.played === 1)
            console.info?.("[rover] native audio playback started", name);
        });
        audio.src = `art/audio/${name}.wav`;
        this.contexts.set(name, audio);
      }
    } catch (e) {
      this.error = String(e);
      this.stop();
      for (const c of this.contexts.values()) c.destroy?.();
      this.contexts.clear();
    }
  }
  private boostLoop = false;
  private boostStarted = 0;
  setBoosting(active: boolean, strength = 1, progress?: number) {
    const audio = this.contexts.get("boost");
    const shouldPlay =
      active && this.enabled && this.active && this.unlocked && !!audio;
    if (shouldPlay && !this.boostLoop) this.boostStarted = this.now();
    if (shouldPlay && audio) {
      const ramp =
        progress ??
        Math.min(1, Math.max(0, (this.now() - this.boostStarted) / 240));
      try {
        audio.playbackRate =
          0.88 + 0.12 * ramp + 0.08 * Math.max(0, Math.min(1, strength));
      } catch {}
    }
    if (shouldPlay === this.boostLoop) return;
    this.boostLoop = shouldPlay;
    if (!audio) return;
    try {
      audio.stop();
      audio.loop = shouldPlay;
      if (shouldPlay) audio.play();
    } catch (e) {
      this.error = String(e);
    }
  }
  play(name: Sound) {
    if (!this.enabled || !this.active || !this.unlocked) return;
    const audio = this.contexts.get(name),
      now = this.now();
    if (
      !audio ||
      now - (this.last.get(name) ?? -Infinity) < (name === "pickup" ? 240 : 180)
    )
      return;
    this.last.set(name, now);
    try {
      audio.stop();
      audio.play();
    } catch (e) {
      this.error = String(e);
    }
  }
  private stop() {
    this.boostLoop = false;
    for (const audio of this.contexts.values())
      try {
        audio.stop();
        audio.loop = false;
      } catch {}
  }
  toggle() {
    this.enabled = !this.enabled;
    this.api.setStorageSync("rover.sound", this.enabled ? "on" : "off");
    if (this.enabled) {
      this.unlock();
      this.play("pickup");
    } else this.stop();
    return this.enabled;
  }
  setActive(active: boolean) {
    this.active = active;
    if (!active) this.stop();
  }
  update(prev: State | null, next: State, id: string) {
    const local = next.players.find(p => p.id === id);
    if (next.phase !== "playing" || next.remaining <= 0 || !local || local.connected === false ||
      (prev && (prev.roomId !== next.roomId || prev.roundId !== next.roundId))) {
      this.setBoosting(false);
    }
    const left = next.players.find((p) => p.id === id)?.readyIn;
    if (
      next.phase === "lobby" &&
      left !== undefined &&
      left > 0 &&
      left <= 10 &&
      (prev?.roomId !== next.roomId ||
        prev?.players.find((p) => p.id === id)?.readyIn !== left)
    )
      this.play("countdown");
    if (
      !prev ||
      !this.active ||
      prev.roomId !== next.roomId ||
      prev.roundId !== next.roundId
    )
      return;
    if (prev.phase === "playing" && next.phase === "finished") {
      this.play("result");
      return;
    }
    const a = prev.players.find((p) => p.id === id),
      b = next.players.find((p) => p.id === id);
    if (prev.phase !== "playing" || next.phase !== "playing" || !a || !b)
      return;
    const cue = recycleCue(prev, next, id);
    if (cue?.deposit)
      this.play(cue.deposit >= CARGO_CAPACITY ? "deposit-full" : cue.deposit >= 5 ? "deposit-medium" : "deposit");
    else if (cue?.full) this.play("cargo-full");
    else if (b.hitSeq > (a.hitSeq ?? 0)) this.play("hit");
    if (!cue?.full && pickupCount(prev, next, id) > 0) this.play("pickup");
    if (b.energy === undefined && b.cooldown > a.cooldown + 0.2)
      this.play("boost");
    if (
      Math.ceil(next.remaining) < Math.ceil(prev.remaining) &&
      next.remaining <= 5 &&
      next.remaining > 0
    )
      this.play("countdown");
  }
  get diagnostics() {
    return {
      enabled: this.enabled,
      backend: "wx.createInnerAudioContext",
      unlocked: this.unlocked,
      active: this.active,
      contexts: this.contexts.size,
      played: this.played,
      lastPlayed: this.lastPlayed,
      error: this.error,
    };
  }
}
