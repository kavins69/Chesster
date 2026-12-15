/** Which side a control targets. Human plays White. */
export type SideId = "you" | "opponent";

export function turnForSide(side: SideId): "w" | "b" {
  return side === "you" ? "w" : "b";
}

export function sideLabel(side: SideId): string {
  return side === "you" ? "You" : "Opponent";
}
