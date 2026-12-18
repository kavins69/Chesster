import type { PieceSymbol } from "chess.js";

/**
 * Extra evaluation terms, all in centipawns from White's point of view. They
 * work on chess.js's 0x88 board and the per-file pawn rank masks built by
 * `evaluate`, so they add no allocation.
 */

type Board = readonly ({ type: PieceSymbol; color: "w" | "b" } | undefined)[];

export const BISHOP_PAIR = 30;

const DOUBLED_PAWN = 14;
const ISOLATED_PAWN = 12;
const PROTECTED_PAWN = 8;
const CONNECTED_PASSED = 15;
/** Passed pawn bonus by relative rank (0 = own back rank). Doubled in the endgame. */
const PASSED_BY_RANK = [0, 6, 12, 24, 40, 70, 110, 0];

const ROOK_OPEN_FILE = 20;
const ROOK_SEMI_OPEN_FILE = 10;
const ROOK_ON_SEVENTH = 15;

function popcount8(x: number): number {
  let n = 0;
  while (x) {
    x &= x - 1;
    n++;
  }
  return n;
}

/**
 * Pawn structure for one colour: doubled, isolated, protected and passed pawns.
 * `own`/`enemy` hold, per file, a bitmask of ranks (bit r = rank r+1) with that
 * colour's pawns. `side` 0 = white (advances to higher ranks), 1 = black.
 */
export function pawnStructure(
  pawnRanks: Uint8Array,
  side: 0 | 1,
  phase: number,
): number {
  const ownBase = side * 8;
  const enemyBase = (1 - side) * 8;
  let score = 0;
  for (let f = 0; f < 8; f++) {
    const own = pawnRanks[ownBase + f]!;
    if (!own) continue;
    const left = f > 0 ? pawnRanks[ownBase + f - 1]! : 0;
    const right = f < 7 ? pawnRanks[ownBase + f + 1]! : 0;
    const neighbours = left | right;
    const count = popcount8(own);
    if (count > 1) score -= DOUBLED_PAWN * (count - 1);
    if (!neighbours) score -= ISOLATED_PAWN * count;

    const eLeft = f > 0 ? pawnRanks[enemyBase + f - 1]! : 0;
    const eRight = f < 7 ? pawnRanks[enemyBase + f + 1]! : 0;
    const enemyNear = pawnRanks[enemyBase + f]! | eLeft | eRight;

    for (let r = 1; r <= 6; r++) {
      if (!((own >> r) & 1)) continue;
      const relRank = side === 0 ? r : 7 - r;
      const behind = side === 0 ? r - 1 : r + 1;
      if ((neighbours >> behind) & 1) score += PROTECTED_PAWN;
      const ahead =
        side === 0 ? enemyNear >> (r + 1) : enemyNear & ((1 << r) - 1);
      if (!ahead) {
        let bonus = PASSED_BY_RANK[relRank]! * (2 - phase);
        // Connected passer: friendly pawn on an adjacent file at same/near rank.
        if ((neighbours >> r) & 1 || (neighbours >> behind) & 1) {
          bonus += CONNECTED_PASSED * (2 - phase);
        }
        score += Math.round(bonus);
      }
    }
  }
  return score;
}

/** Rook on an open / half-open file or on the seventh. `rank` 0-based from own side. */
export function rookActivity(
  pawnRanks: Uint8Array,
  side: 0 | 1,
  file: number,
  rank: number,
): number {
  const own = pawnRanks[side * 8 + file]!;
  const enemy = pawnRanks[(1 - side) * 8 + file]!;
  let score = 0;
  if (!own) score += enemy ? ROOK_SEMI_OPEN_FILE : ROOK_OPEN_FILE;
  const relRank = side === 0 ? rank : 7 - rank;
  if (relRank === 6) score += ROOK_ON_SEVENTH;
  return score;
}

const KNIGHT_STEPS = [-33, -31, -18, -14, 14, 18, 31, 33];
const BISHOP_STEPS = [-17, -15, 15, 17];
const ROOK_STEPS = [-16, -1, 1, 16];

function steps(board: Board, sq: number, dirs: number[], white: boolean): number {
  let n = 0;
  for (let d = 0; d < dirs.length; d++) {
    const step = dirs[d]!;
    let to = sq + step;
    while (!(to & 0x88)) {
      const p = board[to];
      if (!p) {
        n++;
      } else {
        if ((p.color === "w") !== white) n++;
        break;
      }
      to += step;
    }
  }
  return n;
}

/** Mobility relative to a typical square count, weighted per piece type. */
export function mobility(
  board: Board,
  sq: number,
  type: PieceSymbol,
  white: boolean,
): number {
  switch (type) {
    case "n": {
      let n = 0;
      for (let d = 0; d < 8; d++) {
        const to = sq + KNIGHT_STEPS[d]!;
        if (to & 0x88) continue;
        const p = board[to];
        if (!p || (p.color === "w") !== white) n++;
      }
      return (n - 4) * 2;
    }
    case "b":
      return (steps(board, sq, BISHOP_STEPS, white) - 6) * 2;
    case "r":
      return steps(board, sq, ROOK_STEPS, white) - 7;
    case "q":
      return Math.round(
        (steps(board, sq, BISHOP_STEPS, white) +
          steps(board, sq, ROOK_STEPS, white) -
          14) /
          2,
      );
    default:
      return 0;
  }
}
