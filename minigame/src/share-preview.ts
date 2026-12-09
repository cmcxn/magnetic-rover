export type ShareCanvas = HTMLCanvasElement & {
  toTempFilePathSync(options: { destWidth: number; destHeight: number }): string;
};

export function centeredSharePreview(
  screen: HTMLCanvasElement,
  createCanvas: () => ShareCanvas,
): string | undefined {
  const { width, height } = screen;
  if (!width || !height) return;
  try {
    const preview = createCanvas();
    preview.width = 500;
    preview.height = 400;
    const ctx = preview.getContext("2d");
    if (!ctx) return;
    // Trim the empty arena edges on ultrawide phones while keeping the full menu.
    const sourceWidth = Math.min(width, height * 1.85);
    const scale = Math.min(preview.width / sourceWidth, preview.height / height);
    const contentWidth = sourceWidth * scale;
    const contentHeight = height * scale;
    ctx.fillStyle = "#86bed6";
    ctx.fillRect(0, 0, preview.width, preview.height);
    ctx.drawImage(
      screen, (width - sourceWidth) / 2, 0, sourceWidth, height,
      (preview.width - contentWidth) / 2, (preview.height - contentHeight) / 2,
      contentWidth, contentHeight,
    );
    return preview.toTempFilePathSync({ destWidth: preview.width, destHeight: preview.height }) || undefined;
  } catch (error) {
    console.warn("[rover] share preview image", error);
  }
}
