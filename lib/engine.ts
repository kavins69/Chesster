import { Chess, type Move, type Square } from "chess.js";
import bookData from "../data/book/starter.json";

export type SuggestResult = {
  move: string | null;
  score_cp: number;
  mate: number | null;
  pv: string[];
  source: "book" | "search";
  depth: number;
  nodes: number;
  terminal: string | null;
};

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 325,
  b: 335,
  r: 500,
  q: 975,
  k: 0,
};

const PST_PAWN = [
  0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20,
  10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0,
  -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
];
const PST_KNIGHT = [
  -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0,
  10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15,
  0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50,
  -40, -30, -30, -30, -30, -40, -50,
];
const PST_BISHOP = [
  -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5,
  10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0,
  -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10,
  -10, -10, -10, -10, -10, -20,
];
const PST_ROOK = [
  0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0,
];
const PST_QUEEN = [
  -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5,
  5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5,
  5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20,
];
const PST_KING = [
  -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20,
];

const PST: Record<string, number[]> = {
  p: PST_PAWN,
  n: PST_KNIGHT,
  b: PST_BISHOP,
  r: PST_ROOK,
  q: PST_QUEEN,
  k: PST_KING,
};

const MATE = 30_000;
const INF = 100_000;
const BOOK = bookData as Record<string, string[]>;

function sqIndex(square: Square): number {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return rank * 8 + file;
}

function mirrorIndex(i: number): number {
  return i ^ 56;
}

function evaluate(chess: Chess): number {
  const turn = chess.turn();
  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece) continue;
      const sq = `${String.fromCharCode(97 + f)}${8 - r}` as Square;
      let idx = sqIndex(sq);
      if (piece.color === "b") idx = mirrorIndex(idx);
      const val = PIECE_VALUES[piece.type] + (PST[piece.type]?.[idx] ?? 0);
      score += piece.color === "w" ? val : -val;
    }
  }
  score += chess.moves().length * 2 * (turn === "w" ? 1 : -1);
  return turn === "w" ? score : -score;
}

function moveScore(m: Move): number {
  let s = 0;
  if (m.captured) s += 10 * (PIECE_VALUES[m.captured] ?? 0) - (PIECE_VALUES[m.piece] ?? 0);
  if (m.promotion) s += PIECE_VALUES[m.promotion] ?? 0;
  return s;
}

function orderedMoves(chess: Chess, capturesOnly = false): Move[] {
  const moves = capturesOnly
    ? chess.moves({ verbose: true }).filter((m) => m.captured || m.flags.includes("c"))
    : chess.moves({ verbose: true });
  return moves.sort((a, b) => moveScore(b) - moveScore(a));
}

class Searcher {
  nodes = 0;
  private deadline = 0;
  private stop = false;

  private checkTime() {
    if ((this.nodes & 2047) === 0 && Date.now() >= this.deadline) {
      this.stop = true;
      throw new Error("timeout");
    }
  }

  quiesce(chess: Chess, alpha: number, beta: number): number {
    this.nodes++;
    this.checkTime();
    const stand = evaluate(chess);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    for (const m of orderedMoves(chess, true)) {
      chess.move(m);
      const score = -this.quiesce(chess, -beta, -alpha);
      chess.undo();
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  alphabeta(
    chess: Chess,
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
  ): number {
    this.nodes++;
    this.checkTime();
    if (chess.isCheckmate()) return -MATE + ply;
    if (chess.isDraw()) return 0;
    if (depth <= 0) return this.quiesce(chess, alpha, beta);

    let best = -INF;
    const moves = orderedMoves(chess);
    if (moves.length === 0) return chess.isCheck() ? -MATE + ply : 0;

    for (const m of moves) {
      chess.move(m);
      const score = -this.alphabeta(chess, depth - 1, -beta, -alpha, ply + 1);
      chess.undo();
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return best;
  }

  search(
    fen: string,
    depthLimit: number | null,
    timeMs: number,
  ): { move: string | null; score: number; depth: number; pv: string[]; mate: number | null } {
    const chess = new Chess(fen);
    this.nodes = 0;
    this.stop = false;
    this.deadline = Date.now() + timeMs;

    let bestMove: Move | null = null;
    let bestScore = 0;
    let reached = 0;
    const maxDepth = depthLimit ?? 64;

    try {
      for (let d = 1; d <= maxDepth; d++) {
        let localBest: Move | null = null;
        let localScore = -INF;
        const moves = orderedMoves(chess);
        if (bestMove) {
          const i = moves.findIndex(
            (m) => m.from === bestMove!.from && m.to === bestMove!.to && m.promotion === bestMove!.promotion,
          );
          if (i > 0) {
            const [bm] = moves.splice(i, 1);
            moves.unshift(bm);
          }
        }
        for (const m of moves) {
          chess.move(m);
          const score = -this.alphabeta(chess, d - 1, -INF, INF, 1);
          chess.undo();
          if (score > localScore) {
            localScore = score;
            localBest = m;
          }
        }
        if (localBest) {
          bestMove = localBest;
          bestScore = localScore;
          reached = d;
        }
        if (depthLimit != null && d >= depthLimit) break;
        if (Math.abs(bestScore) >= MATE - 100) break;
      }
    } catch {
      // keep last completed iteration
    }

    let mate: number | null = null;
    if (bestScore >= MATE - 100) mate = Math.max(1, Math.ceil((MATE - bestScore) / 2));
    if (bestScore <= -MATE + 100) mate = -Math.max(1, Math.ceil((MATE + bestScore) / 2));

    const uci = bestMove
      ? `${bestMove.from}${bestMove.to}${bestMove.promotion ?? ""}`
      : null;
    return {
      move: uci,
      score: bestScore,
      depth: reached,
      pv: uci ? [uci] : [],
      mate,
    };
  }
}

function bookKey(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 4).join(" ");
}

function terminalReason(chess: Chess): string | null {
  if (chess.isCheckmate()) return "checkmate";
  if (chess.isStalemate()) return "stalemate";
  if (chess.isInsufficientMaterial()) return "insufficient";
  if (chess.isThreefoldRepetition()) return "threefold";
  if (chess.isDraw()) return "draw";
  return null;
}

export function suggestMove(
  fen: string,
  opts: { timeMs?: number | null; depth?: number | null; useBook?: boolean } = {},
): SuggestResult {
  const depth = opts.depth ?? null;
  const timeMs = opts.timeMs ?? 2000;
  if (depth != null && depth <= 0) throw new Error("depth must be a positive integer");
  if (depth == null && timeMs <= 0) throw new Error("time_ms must be a positive integer");

  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch (e) {
    throw new Error(`invalid FEN: ${e instanceof Error ? e.message : String(e)}`);
  }

  const terminal = terminalReason(chess);
  if (chess.isGameOver()) {
    return {
      move: null,
      score_cp: chess.isCheckmate() ? -MATE : 0,
      mate: chess.isCheckmate() ? 0 : null,
      pv: [],
      source: "search",
      depth: 0,
      nodes: 0,
      terminal: terminal ?? "terminal",
    };
  }

  if (opts.useBook !== false) {
    const entries = BOOK[bookKey(fen)];
    if (entries?.length) {
      for (const uci of entries) {
        const from = uci.slice(0, 2) as Square;
        const to = uci.slice(2, 4) as Square;
        const promotion = (uci[4] as "q" | "r" | "b" | "n" | undefined) || undefined;
        const tryMove = chess.move({ from, to, promotion });
        if (tryMove) {
          chess.undo();
          return {
            move: uci,
            score_cp: 15,
            mate: null,
            pv: [uci],
            source: "book",
            depth: 0,
            nodes: 0,
            terminal: null,
          };
        }
      }
    }
  }

  const searcher = new Searcher();
  const result = searcher.search(
    fen,
    depth,
    depth != null ? 60_000 : timeMs,
  );
  return {
    move: result.move,
    score_cp: result.score,
    mate: result.mate,
    pv: result.pv,
    source: "search",
    depth: result.depth,
    nodes: searcher.nodes,
    terminal: null,
  };
}
