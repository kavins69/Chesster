import type { Chess, Move, Square } from "chess.js";

export type TargetKind = "quiet" | "capture" | "castle" | "ep";

export type MoveEventTag =
  | "check"
  | "checkmate"
  | "stalemate"
  | "draw"
  | "capture"
  | "enpassant"
  | "castle"
  | "promotion"
  | "double";

export type LastMoveInfo = {
  from: Square;
  to: Square;
  san: string;
  tags: MoveEventTag[];
};

/** Classify each legal destination for a selected piece. */
export function classifyTargets(
  game: Chess,
  from: Square | null,
): Map<Square, TargetKind> {
  const map = new Map<Square, TargetKind>();
  if (!from) return map;
  for (const m of game.moves({ square: from, verbose: true })) {
    const to = m.to as Square;
    if (m.flags.includes("k") || m.flags.includes("q")) {
      map.set(to, "castle");
    } else if (m.flags.includes("e")) {
      map.set(to, "ep");
    } else if (m.captured || m.flags.includes("c")) {
      map.set(to, "capture");
    } else {
      map.set(to, "quiet");
    }
  }
  return map;
}

export function kingSquare(game: Chess, color: "w" | "b"): Square | null {
  const board = game.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = board[r][f];
      if (p && p.type === "k" && p.color === color) {
        return `${String.fromCharCode(97 + f)}${8 - r}` as Square;
      }
    }
  }
  return null;
}

/** Tags describing what just happened after `move` on `after`. */
export function tagsForMove(after: Chess, move: Move): MoveEventTag[] {
  const tags: MoveEventTag[] = [];
  if (move.flags.includes("k") || move.flags.includes("q")) tags.push("castle");
  if (move.flags.includes("e")) tags.push("enpassant");
  else if (move.captured || move.flags.includes("c")) tags.push("capture");
  if (move.flags.includes("p") || move.promotion) tags.push("promotion");
  if (move.flags.includes("b")) tags.push("double");
  if (after.isCheckmate()) tags.push("checkmate");
  else if (after.isCheck()) tags.push("check");
  else if (after.isStalemate()) tags.push("stalemate");
  else if (after.isDraw()) tags.push("draw");
  return tags;
}

export function describeMoveEvent(info: LastMoveInfo | null): string {
  if (!info) return "";
  const label: Record<MoveEventTag, string> = {
    check: "Check",
    checkmate: "Checkmate",
    stalemate: "Stalemate",
    draw: "Draw",
    capture: "Capture",
    enpassant: "En passant",
    castle: "Castle",
    promotion: "Promotion",
    double: "Double push",
  };
  const parts = info.tags.map((t) => label[t]);
  return parts.length ? `${info.san} · ${parts.join(" · ")}` : info.san;
}

export const EVENT_TAG_LABEL: Record<MoveEventTag, string> = {
  check: "Check",
  checkmate: "Checkmate",
  stalemate: "Stalemate",
  draw: "Draw",
  capture: "Capture",
  enpassant: "En passant",
  castle: "Castle",
  promotion: "Promotion",
  double: "Double push",
};
