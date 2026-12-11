import Phaser from "phaser";
import { GUIDE_CARDS } from "../../client/src/onboarding";
import { guideArtScale, guideLayout } from "./guide-layout";
type View = {
  visible: boolean;
  canClose: boolean;
  seconds: number;
  fromOpening?: boolean;
  ready?: number;
};
export class TutorialScene extends Phaser.Scene {
  private layer?: Phaser.GameObjects.Container;
  private signature = "";
  private button = { x: 0, y: 0, w: 0, h: 0 };
  constructor(
    private model: () => View,
    private dismiss: () => void,
    private insets: () => { left: number; right: number; top: number; capsuleBottom?: number },
  ) {
    super("tutorial");
  }
  preload() {
    this.load.image("guide-art", "art/cartoon/guide.jpg");
  }
  create() {
    this.layer = this.add.container(0, 0);
    const ratio =
      (this.textures.get("guide-art").getSourceImage() as HTMLImageElement)
        .width / 1659;
    GUIDE_CARDS.forEach((c, i) =>
      this.textures
        .get("guide-art")
        .add(
          i,
          0,
          Math.round(c.x * ratio),
          Math.round(c.y * ratio),
          Math.round(c.w * ratio),
          Math.round(c.h * ratio),
        ),
    );
  }
  press(x: number, y: number) {
    const m = this.model();
    if (!m.visible) return false;
    const b = this.button;
    if (m.canClose && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
      this.dismiss();
    return true;
  }
  update() {
    if (!this.layer) return;
    const m = this.model(),
      w = this.scale.width,
      h = this.scale.height;
    this.layer.setVisible(m.visible);
    if (!m.visible) {
      this.signature = "";
      return;
    }
    const insets = this.insets();
    const key = JSON.stringify([m, w, h, insets]);
    if (key === this.signature) return;
    this.signature = key;
    this.layer.removeAll(true);
    const g = this.add.graphics();
    this.layer.add(g);
    g.fillStyle(0x142b3e, 0.78).fillRect(0, 0, w, h);
    const { left, top, panelWidth, panelHeight, centerX, columns, gridLeft, gridTop,
      cardWidth: cw, cardHeight: ch, buttonY } = guideLayout(w, h, insets);
    g.fillStyle(0xfff7e5, 0.98).fillRoundedRect(left, top, panelWidth, panelHeight, 20);
    g.lineStyle(2, 0xe5c785).strokeRoundedRect(left, top, panelWidth, panelHeight, 20);
    const text = (
      x: number,
      y: number,
      s: string,
      size: number,
      color = "#173d63",
    ) => {
      const t = this.add
        .text(x, y, s, {
          fontFamily: "sans-serif",
          fontSize: size + "px",
          color,
          resolution: Math.min(3, this.game.canvas.width / w),
        })
        .setOrigin(0.5);
      this.layer!.add(t);
      return t;
    };
    text(centerX, top + 22, "玩法说明", 26);
    text(centerX, top + 47, "100 秒争夺战 · 回收电池，争夺第一", 13);
    GUIDE_CARDS.forEach((c, i) => {
      const x = gridLeft + (i % columns) * cw,
        y = gridTop + Math.floor(i / columns) * ch;
      g.fillStyle(0xfffaee).fillRoundedRect(x + 3, y, cw - 6, ch - 8, 12);
      text(x + cw / 2, y + 13, `${i + 1} ${c.title}`, Math.min(17, cw / 10));
      const artHeight = Math.max(1, ch - 80);
      const img = this.add
        .image(x + cw / 2, y + 29 + artHeight / 2, "guide-art", i);
      img.setScale(guideArtScale(cw - 18, artHeight, img.width, img.height));
      this.layer!.add(img);
      text(x + cw / 2, y + ch - 39, c.text, Math.min(14, cw / 12));
      text(x + cw / 2, y + ch - 20, c.detail, Math.min(12, cw / 13), "#587087");
    });
    this.button = {
      x: centerX - Math.min(180, panelWidth / 2 - 12),
      y: buttonY,
      w: Math.min(360, panelWidth - 24),
      h: 36,
    };
    const b = this.button;
    g.fillStyle(m.canClose ? 0xf4c961 : 0xe6cc94).fillRoundedRect(
      b.x,
      b.y,
      b.w,
      b.h,
      18,
    );
    text(
      centerX,
      b.y + 18,
      m.fromOpening
        ? "返回首页"
        : `${m.canClose ? "我知道了 · 点击关闭" : "了解玩法"} · ${m.seconds} 秒后自动关闭`,
      14,
    );
    if (!m.fromOpening) text(centerX, h - 23, "关闭后，请在房间中点击准备", 11);
    if (m.ready !== undefined) {
      const warning =
        m.ready <= 10
          ? `请在 ${m.ready} 秒内准备`
          : `准备倒计时 ${m.ready} 秒`;
      const badgeWidth = 145;
      const badgeX = left + panelWidth - badgeWidth - 12;
      g.fillStyle(m.ready <= 10 ? 0xb82f36 : 0x294966)
        .fillRoundedRect(badgeX, top + 10, badgeWidth, 25, 10);
      text(badgeX + badgeWidth / 2, top + 22, warning, 12, "#ffffff");
    }
  }
}
