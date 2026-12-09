import { sharedRank, type State } from "../../client/src/types";

export function resultShareMessage(
  state: State,
  self: string,
  createCanvas: () => HTMLCanvasElement & {
    toTempFilePathSync(options: { destWidth: number; destHeight: number }): string;
  },
): { title: string; imageUrl?: string } {
  const results = state.results ?? [...state.players].sort((a, b) => b.score - a.score);
  const player = results.find((entry) => entry.id === self);
  const title = player
    ? `磁力小车 · 第 ${sharedRank(results, player.score)} 名 · ${player.score} 分`
    : "磁力小车 · 本局成绩";

  try {
    const canvas = createCanvas();
    canvas.width = 500;
    canvas.height = 400;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { title };
    ctx.fillStyle = "#fff2d7";
    ctx.fillRect(0, 0, 500, 400);
    ctx.fillStyle = "#163149";
    ctx.fillRect(0, 0, 500, 88);
    ctx.fillStyle = "#fff2d7";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 31px sans-serif";
    ctx.fillText("磁力小车 · 本局结算", 250, 44);

    results.slice(0, 8).forEach((entry, index) => {
      const rank = sharedRank(results, entry.score);
      const y = 103 + index * 35;
      ctx.fillStyle = entry.id === self ? "#ffcf59" : "#e7e3d9";
      ctx.fillRect(28, y, 444, 30);
      ctx.fillStyle = "#163149";
      ctx.textAlign = "left";
      ctx.font = "bold 21px sans-serif";
      const label = entry.id === self ? "我" : entry.isBot ? "AI 车手" : "车手";
      ctx.fillText(`第 ${rank} 名   ${label}`, 43, y + 15);
      ctx.textAlign = "right";
      ctx.fillText(`${entry.score} 分`, 457, y + 15);
    });
    const imageUrl = canvas.toTempFilePathSync({ destWidth: 500, destHeight: 400 });
    return imageUrl ? { title, imageUrl } : { title };
  } catch (error) {
    console.warn("[rover] share results image", error);
    return { title };
  }
}
