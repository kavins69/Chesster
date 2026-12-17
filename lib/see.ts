import type { PieceSymbol } from "chess.js";
import type { Move } from "@/lib/fastMoves";

type Cell = { type: PieceSymbol; color: "w" | "b" } | undefined;

const VAL: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const KNIGHT = [-33, -31, -18, -14, 14, 18, 31, 33];
const KING = [-17, -16, -15, -1, 1, 15, 16, 17];
const BISHOP = [-17, -15, 15, 17];
const ROOK = [-16, -1, 1, 16];

function sq0x88(sq: string): number {
  return (8 - Number(sq[1])) * 16 + (sq.charCodeAt(0) - 97);
}

/** Least-valuable attacker of `to` for `want`. */
function attacker(board: Cell[], to: number, want: "w" | "b"): number {
  const pawnDir = want === "w" ? 1 : -1;
  for (const df of [-1, 1]) {
    const fr = to + pawnDir * 16 + df;
    if (fr & 0x88) continue;
    const p = board[fr];
    if (p && p.color === want && p.type === "p") return fr;
  }
  let best = -1;
  let bestVal = 1e9;
  const take = (fr: number) => {
    const p = board[fr];
    if (!p || p.color !== want) return;
    const v = VAL[p.type] ?? 0;
    if (v < bestVal) {
      bestVal = v;
      best = fr;
    }
  };
  for (const d of KNIGHT) {
    const fr = to + d;
    if (!(fr & 0x88)) {
      const p = board[fr];
      if (p && p.color === want && p.type === "n") take(fr);
    }
  }
  for (const step of BISHOP) {
    let fr = to + step;
    while (!(fr & 0x88)) {
      const p = board[fr];
      if (p) {
        if (p.color === want && (p.type === "b" || p.type === "q")) take(fr);
        break;
      }
      fr += step;
    }
  }
  for (const step of ROOK) {
    let fr = to + step;
    while (!(fr & 0x88)) {
      const p = board[fr];
      if (p) {
        if (p.color === want && (p.type === "r" || p.type === "q")) take(fr);
        break;
      }
      fr += step;
    }
  }
  for (const d of KING) {
    const fr = to + d;
    if (!(fr & 0x88)) {
      const p = board[fr];
      if (p && p.color === want && p.type === "k") take(fr);
    }
  }
  return best;
}

/**
 * Static exchange evaluation of a capture, in cp for the side that moves.
 * Negative means the exchange loses material.
 */
export function seeMove(
  src: readonly Cell[],
  m: Move,
  whiteToMove: boolean,
): number {
  const board = src.slice();
  const from = sq0x88(m.from);
  const to = sq0x88(m.to);
  const gains: number[] = [];

  // gain[i] = value of the piece captured on step i (the occupant of `to`).
  const first =
    (VAL[m.captured ?? board[to]?.type ?? "p"] ?? 100) +
    (m.promotion ? VAL[m.promotion]! - VAL.p! : 0);
  gains.push(first);

  const mover = m.promotion
    ? ({ type: m.promotion, color: whiteToMove ? "w" : "b" } as Cell)
    : board[from];
  board[from] = undefined;
  board[to] = mover;

  let stm: "w" | "b" = whiteToMove ? "b" : "w";
  for (;;) {
    const att = attacker(board, to, stm);
    if (att < 0) break;
    // Capturing whatever currently sits on `to`.
    gains.push(VAL[board[to]!.type] ?? 0);
    const piece = board[att]!;
    board[att] = undefined;
    board[to] = piece;
    if (piece.type === "k") break;
    stm = stm === "w" ? "b" : "w";
  }

  let score = 0;
  for (let i = gains.length - 1; i > 0; i--) {
    score = Math.max(0, gains[i]! - score);
  }
  return gains[0]! - score;
}
