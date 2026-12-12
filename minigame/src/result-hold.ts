import type { State } from "../../client/src/types";

const RESULT_HOLD_MS = 30_000;

export class ResultHold {
  private result?: State;
  private expiresAt = 0;

  observe(state: State | null, now: number) {
    if (
      !state ||
      state.phase === "playing" ||
      (this.result &&
        (this.result.roomId !== state.roomId ||
          this.result.roundId !== state.roundId))
    ) {
      this.reset();
    }
    if (state?.phase !== "finished") return;
    if (!this.result) this.expiresAt = now + RESULT_HOLD_MS;
    this.result = state;
  }

  view(state: State | null, now: number) {
    if (state?.phase === "lobby" && this.result && now < this.expiresAt) {
      return this.result;
    }
    return state;
  }

  dismiss() {
    this.expiresAt = 0;
  }

  reset() {
    this.result = undefined;
    this.dismiss();
  }
}
