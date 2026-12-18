import type { Square } from "chess.js";
import type { Move } from "@/lib/fastMoves";

const MAX_PLY = 64;
const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

function sqIndex(square: Square): number {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return rank * 8 + file;
}

function moveKey(m: Move): string {
  return `${m.from}${m.to}${m.promotion ?? ""}`;
}

/** TT move → promotions → good captures → killers → counters → history → bad captures. */
export class MoveOrderer {
  private killers: [string | null, string | null][] = Array.from(
    { length: MAX_PLY },
    () => [null, null],
  );
  /** history[color][from][to] — color 0 = black, 1 = white */
  private history: number[][][] = [
    Array.from({ length: 64 }, () => Array(64).fill(0)),
    Array.from({ length: 64 }, () => Array(64).fill(0)),
  ];
  /** counter[color][prevFrom][prevTo] = move key that refuted it */
  private counters: (string | null)[][][] = [
    Array.from({ length: 64 }, () => Array(64).fill(null)),
    Array.from({ length: 64 }, () => Array(64).fill(null)),
  ];

  /** Clear killers each search; keep history/counters so successive moves warm up. */
  clear() {
    this.killers = Array.from({ length: MAX_PLY }, () => [null, null]);
  }

  clearHistory() {
    this.history = [
      Array.from({ length: 64 }, () => Array(64).fill(0)),
      Array.from({ length: 64 }, () => Array(64).fill(0)),
    ];
    this.counters = [
      Array.from({ length: 64 }, () => Array(64).fill(null)),
      Array.from({ length: 64 }, () => Array(64).fill(null)),
    ];
  }

  updateKiller(ply: number, move: Move) {
    if (ply < 0 || ply >= MAX_PLY) return;
    const key = moveKey(move);
    const slot = this.killers[ply]!;
    if (slot[0] !== key) {
      slot[1] = slot[0];
      slot[0] = key;
    }
  }

  isKiller(ply: number, move: Move): boolean {
    const slot = this.killers[ply];
    if (!slot) return false;
    const key = moveKey(move);
    return slot[0] === key || slot[1] === key;
  }

  updateHistory(turn: "w" | "b", move: Move, depth: number) {
    const color = turn === "w" ? 1 : 0;
    const from = sqIndex(move.from);
    const to = sqIndex(move.to);
    const bonus = depth * depth;
    const row = this.history[color]![from]!;
    row[to] = Math.min((row[to] ?? 0) + bonus, 100_000);
  }

  updateCounter(turn: "w" | "b", prev: Move | null, move: Move) {
    if (!prev) return;
    const color = turn === "w" ? 1 : 0;
    this.counters[color]![sqIndex(prev.from)]![sqIndex(prev.to)] = moveKey(move);
  }

  isCounter(turn: "w" | "b", prev: Move | null, move: Move): boolean {
    if (!prev) return false;
    const color = turn === "w" ? 1 : 0;
    return (
      this.counters[color]![sqIndex(prev.from)]![sqIndex(prev.to)] === moveKey(move)
    );
  }

  private mvvLva(m: Move): number {
    if (!m.captured) return 0;
    return 10 * (PIECE_VALUES[m.captured] ?? 0) - (PIECE_VALUES[m.piece] ?? 0);
  }

  scoreMove(
    m: Move,
    ply: number,
    ttMove: Move | null,
    turn: "w" | "b",
    prev: Move | null = null,
    seeScore: number | null = null,
  ): number {
    if (ttMove && moveKey(m) === moveKey(ttMove)) return 1_000_000;
    if (m.promotion) {
      let base = 700_000 + (PIECE_VALUES[m.promotion] ?? 0);
      if (m.captured) base += this.mvvLva(m);
      return base;
    }
    if (m.captured) {
      // Winning / equal SEE first; losing SEE after quiets.
      if (seeScore !== null && seeScore < 0) return -10_000 + this.mvvLva(m);
      return 500_000 + this.mvvLva(m) + Math.min(seeScore ?? 0, 900);
    }
    if (ply < MAX_PLY) {
      const key = moveKey(m);
      const slot = this.killers[ply]!;
      if (slot[0] === key) return 400_000;
      if (slot[1] === key) return 399_000;
    }
    if (this.isCounter(turn, prev, m)) return 350_000;
    const color = turn === "w" ? 1 : 0;
    return this.history[color]![sqIndex(m.from)]![sqIndex(m.to)] ?? 0;
  }

  ordered(
    moves: Move[],
    ply: number,
    turn: "w" | "b",
    ttMove: Move | null = null,
    prev: Move | null = null,
    seeOf?: (m: Move) => number,
  ): Move[] {
    return moves
      .slice()
      .sort((a, b) => {
        const sa = a.captured && seeOf ? seeOf(a) : null;
        const sb = b.captured && seeOf ? seeOf(b) : null;
        return (
          this.scoreMove(b, ply, ttMove, turn, prev, sb) -
          this.scoreMove(a, ply, ttMove, turn, prev, sa)
        );
      });
  }
}
