interface GuideInsets {
  left: number;
  right: number;
  top: number;
  capsuleBottom?: number;
}

export function guideLayout(width: number, height: number, insets: GuideInsets) {
  const left = Math.max(24, insets.left);
  const right = Math.max(24, insets.right);
  const top = Math.max(12, insets.top + 8, (insets.capsuleBottom ?? 0) + 8);
  const panelWidth = width - left - right;
  const panelHeight = height - top - 12;
  const columns = panelWidth < panelHeight * 1.55 && panelHeight >= 480 ? 2 : 4;
  const rows = 4 / columns;
  const gridWidth = Math.min(panelWidth - 36, columns * 290);
  const cardWidth = gridWidth / columns;
  const gridTop = top + 66;
  const buttonY = height - 69;
  return {
    left, top, panelWidth, panelHeight, columns, cardWidth, gridTop, buttonY,
    centerX: left + panelWidth / 2,
    gridLeft: left + (panelWidth - gridWidth) / 2,
    cardHeight: (buttonY - 10 - gridTop) / rows,
  };
}

export function guideArtScale(width: number, height: number, sourceWidth: number, sourceHeight: number) {
  return Math.min(width / sourceWidth, height / sourceHeight);
}
