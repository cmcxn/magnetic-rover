interface WindowGeometry {
  windowWidth: number;
  windowHeight: number;
  safeArea?: { left: number; right: number; top: number; bottom: number };
}

export function landscapeViewport(
  info: WindowGeometry,
  capsuleBottom: number,
  previous?: { width: number; height: number; left: number; right: number; top: number; capsuleBottom: number },
) {
  const { windowWidth: width, windowHeight: height, safeArea } = info;
  if (!Number.isFinite(width) || !Number.isFinite(height) || height <= 0 || width < height)
    return previous;

  // While WeChat dismisses the share sheet, the safe area can still describe
  // the portrait window even after the landscape window size has returned.
  const coherent = safeArea &&
    safeArea.left >= 0 && safeArea.right <= width &&
    safeArea.right - safeArea.left >= width / 2 &&
    safeArea.top >= 0 && safeArea.top <= height / 4 &&
    safeArea.bottom - safeArea.top >= height / 2;
  const last = previous?.width === width && previous.height === height ? previous : undefined;
  return {
    width,
    height,
    left: coherent ? Math.max(24, safeArea.left + 12) : last?.left ?? 24,
    right: coherent ? Math.max(24, width - safeArea.right + 12) : last?.right ?? 24,
    top: coherent ? Math.max(8, safeArea.top) : last?.top ?? 8,
    capsuleBottom: capsuleBottom > 0 && capsuleBottom <= height / 4
      ? capsuleBottom
      : last?.capsuleBottom ?? 0,
  };
}
