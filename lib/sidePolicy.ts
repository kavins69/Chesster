/** Per-side Chesster behavior chosen by the user. */
export type SidePolicy = {
  /** Show the engine's best move (hint / engine line) without requiring a click. */
  show: boolean;
  /** Play the engine's best move automatically for this side. */
  play: boolean;
};

export type EngineAction = "play" | "show" | "none";

/** Prefer playing when both are on; otherwise show-only; otherwise idle. */
export function engineActionForSide(policy: SidePolicy): EngineAction {
  if (policy.play) return "play";
  if (policy.show) return "show";
  return "none";
}

/**
 * Human is White. Side to move `'w'` → you; `'b'` → opponent.
 */
export function policyForTurn(
  turn: "w" | "b",
  you: SidePolicy,
  opponent: SidePolicy,
): SidePolicy {
  return turn === "w" ? you : opponent;
}
