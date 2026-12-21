import { Chess, type Move as ChessMove, type Square } from "chess.js";
import {
  BISHOP_PAIR,
  mobility,
  pawnStructure,
  rookActivity,
} from "@/lib/evalTerms";
import {
  boardKey,
  generateMoves,
  generatePseudoMoves,
  makeMove,
  makeNullMove,
  rawBoard,
  tryMakeMove,
  unmakeMove,
  unmakeNullMove,
  type Move,
} from "@/lib/fastMoves";
import bookData from "../data/book/starter.json";
import { MoveOrderer } from "@/lib/moveOrder";
import { seeMove } from "@/lib/see";
import { TranspositionTable, TTFlag } from "@/lib/tt";

export type SearchAlgorithm = "alphabeta" | "minimax";

export const DEFAULT_ALGORITHM: SearchAlgorithm = "alphabeta";

export const ALGORITHM_LABEL: Record<SearchAlgorithm, string> = {
  alphabeta: "Alpha-beta",
  minimax: "Minimax",
};

export type SuggestResult = {
  move: string | null;
  score_cp: number;
  mate: number | null;
  pv: string[];
  source: "book" | "search";
  algorithm: SearchAlgorithm;
  depth: number;
  nodes: number;
  terminal: string | null;
};

export const MAX_DEPTH = 20;
export const MAX_TIME_MS = 600_000;
export const DEFAULT_TIME_MS = 900;

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

/** Flip rank order so literals written rank-8-first become a1=0 indexing. */
function flipRanks(table: number[]): number[] {
  const out = new Array<number>(64);
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      out[r * 8 + f] = table[(7 - r) * 8 + f]!;
    }
  }
  return out;
}

// Tables below are written rank-8 → rank-1 (diagram order), then flipped to a1=0.
const PST_PAWN = flipRanks([
  0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20,
  10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0,
  -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
]);
const PST_KNIGHT = flipRanks([
  -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0,
  10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15,
  0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50,
  -40, -30, -30, -30, -30, -40, -50,
]);
const PST_BISHOP = flipRanks([
  -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5,
  10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0,
  -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10,
  -10, -10, -10, -10, -10, -20,
]);
const PST_ROOK = flipRanks([
  0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0,
]);
const PST_QUEEN = flipRanks([
  -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5,
  5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5,
  5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20,
]);

/** Middlegame: stay safe on the back rank (a1=0). */
const PST_KING_MG = flipRanks([
  -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20,
]);

/** Endgame: centralize the king (already a1=0 oriented). */
const PST_KING_EG = [
  -50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30,
  -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30,
  40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0,
  -30, -30, -50, -30, -30, -30, -30, -30, -30, -50,
];

const PST: Record<string, number[]> = {
  p: PST_PAWN,
  n: PST_KNIGHT,
  b: PST_BISHOP,
  r: PST_ROOK,
  q: PST_QUEEN,
};

const PHASE_MAX =
  4 * PIECE_VALUES.n +
  4 * PIECE_VALUES.b +
  4 * PIECE_VALUES.r +
  2 * PIECE_VALUES.q;
const KING_SHIELD_BONUS = 14;
const KING_OPEN_FILE_PENALTY = 18;

const MATE = 30_000;
const MATE_BOUND = 29_000;
const INF = 100_000;
/**
 * Among non-mate root scores, treat moves within this many cp as equal for
 * variety. Zero = always play the scored best (strongest play).
 */
const NEAR_BEST_CP = 0;
/** Aspiration window around the previous iteration's score (centipawns). */
const ASPIRATION_WINDOW = 40;
/** Minimax has no cutoffs, so its capture extension is kept shallow to stay inside the time budget. */
const MINIMAX_QDEPTH = 3;
const MM_Q_BASE = 100;
const MM_TABLE_MAX = 1_500_000;
const BOOK = bookData as Record<string, string[]>;

/** Alpha-beta selectivity. Each can be switched off to A/B test it in self-play. */
export type SearchFeatures = {
  /** Null-move pruning: if passing the move still fails high, cut. */
  nmp: boolean;
  /** Late move reductions: search late quiet moves shallower first. */
  lmr: boolean;
  /** Reverse futility pruning: static eval far above beta at shallow depth. */
  rfp: boolean;
  /** Evaluation: doubled / isolated / protected / passed pawns. */
  evalPawns: boolean;
  /** Evaluation: bishop pair, rooks on open files and the seventh. */
  evalPieces: boolean;
  /** Evaluation: piece mobility. */
  evalMobility: boolean;
  /** Extend one ply when a move gives check. */
  checkExt: boolean;
  /** Razoring: drop into quiescence at depth 1 when far below alpha. */
  razor: boolean;
  /** Forward futility pruning of quiet moves at shallow depth. */
  futility: boolean;
  /** Quiescence delta pruning of hopeless captures. */
  delta: boolean;
};

export const DEFAULT_FEATURES: SearchFeatures = {
  nmp: true,
  lmr: true,
  rfp: true,
  evalPawns: true,
  evalPieces: true,
  evalMobility: false,
  checkExt: true,
  razor: true,
  futility: true,
  delta: true,
};

/** Evaluation switches read by `evaluate`; set at the start of each search. */
const evalFlags = { pawns: true, pieces: true, mobility: false };

/** Zobrist → static eval cache (cleared when flags change or it grows too large). */
const evalCache = new Map<bigint, number>();
const EVAL_CACHE_MAX = 250_000;

export function setEvalFlags(f: {
  pawns: boolean;
  pieces: boolean;
  mobility: boolean;
}) {
  if (
    evalFlags.pawns !== f.pawns ||
    evalFlags.pieces !== f.pieces ||
    evalFlags.mobility !== f.mobility
  ) {
    evalCache.clear();
  }
  evalFlags.pawns = f.pawns;
  evalFlags.pieces = f.pieces;
  evalFlags.mobility = f.mobility;
}

const RFP_MARGIN = 120;
const LMR_FULL_MOVES = 3;
/** Forward futility margins by remaining depth (quiet moves only). */
const FUTILITY_MARGIN = [0, 150, 300, 500];
/** Razor margin: at depth 1, drop into quiescence when far below alpha. */
const RAZOR_MARGIN = 300;
/** Quiescence delta pruning: skip captures that cannot raise alpha. */
const DELTA_MARGIN = 200;
/** Small bonus for the side to move (tempo). */
const TEMPO = 12;

function hasNonPawnMaterial(chess: Chess, color: "w" | "b"): boolean {
  const board = rawBoard(chess);
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) {
      sq += 7;
      continue;
    }
    const p = board[sq];
    if (p && p.color === color && p.type !== "p" && p.type !== "k") return true;
  }
  return false;
}

const positionKey = boardKey;
const repHash = boardKey;

/**
 * Occurrence counts for repetition detection during search.
 * Seeded from the game history, then pushed/popped with each search move.
 * A count of 2+ is scored as a draw (same idea as python-chess is_repetition(2)).
 */
class RepetitionTable {
  private counts = new Map<bigint, number>();

  clear() {
    this.counts.clear();
  }

  /** Replay verbose history so counts match the live board (incl. current). */
  seedFrom(chess: Chess) {
    this.counts.clear();
    const moves = chess.history({ verbose: true });
    if (!moves.length) {
      this.push(repHash(chess));
      return;
    }
    const replay = new Chess(moves[0]!.before);
    this.push(repHash(replay));
    for (const m of moves) {
      replay.move({
        from: m.from,
        to: m.to,
        promotion: m.promotion,
      });
      this.push(repHash(replay));
    }
  }

  push(hash: bigint) {
    this.counts.set(hash, (this.counts.get(hash) ?? 0) + 1);
  }

  pop(hash: bigint) {
    const next = (this.counts.get(hash) ?? 1) - 1;
    if (next <= 0) this.counts.delete(hash);
    else this.counts.set(hash, next);
  }

  atLeast(hash: bigint, n: number): boolean {
    return (this.counts.get(hash) ?? 0) >= n;
  }
}

/** Apply a UCI move; returns null if illegal. */
export function applyUciToChess(chess: Chess, uci: string): ChessMove | null {
  return chess.move({
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
    promotion: (uci[4] as "q" | "r" | "b" | "n" | undefined) || undefined,
  });
}

/**
 * Build a board that retains move history (needed for threefold / search draws).
 * `historyUci` are moves from `fen` (the starting position of this game/segment).
 */
export function boardWithHistory(fen: string, historyUci: string[] = []): Chess {
  const chess = new Chess(fen);
  for (const uci of historyUci) {
    const moved = applyUciToChess(chess, uci);
    if (!moved) {
      throw new Error(`invalid history move: ${uci}`);
    }
  }
  return chess;
}

/** Store mate scores relative to the current node. */
function adjustMateIn(score: number, ply: number): number {
  if (score > MATE_BOUND) return score - ply;
  if (score < -MATE_BOUND) return score + ply;
  return score;
}

/** Restore mate scores to the current ply. */
function adjustMateOut(score: number, ply: number): number {
  if (score > MATE_BOUND) return score + ply;
  if (score < -MATE_BOUND) return score - ply;
  return score;
}

function findUci(moves: Move[], uci: string): Move | null {
  const from = uci.slice(0, 2) as Square;
  const to = uci.slice(2, 4) as Square;
  const promotion =
    (uci[4] as "q" | "r" | "b" | "n" | undefined) || undefined;
  return (
    moves.find(
      (m) =>
        m.from === from &&
        m.to === to &&
        (m.promotion ?? undefined) === promotion,
    ) ?? null
  );
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

/**
 * Book lists are ordered strongest-first (proven main lines first). Always
 * play the main move for maximum strength against external engines.
 */
function pickBookMove(legal: string[]): string {
  return legal[0]!;
}

function moveUci(m: Move): string {
  return `${m.from}${m.to}${m.promotion ?? ""}`;
}

function sqIndex(square: Square): number {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return rank * 8 + file;
}

function mirrorIndex(i: number): number {
  return i ^ 56;
}

function gamePhase(chess: Chess): number {
  let phase = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece || piece.type === "p" || piece.type === "k") continue;
      phase += PIECE_VALUES[piece.type] ?? 0;
    }
  }
  return PHASE_MAX > 0 ? Math.min(1, phase / PHASE_MAX) : 0;
}

function kingPst(idx: number, phase: number): number {
  return Math.round(
    PST_KING_MG[idx]! * phase + PST_KING_EG[idx]! * (1 - phase),
  );
}

/** Pawn shield / open-file penalty around the king (color-relative). */
function kingSafety(
  board: ReturnType<Chess["board"]>,
  kingFile: number,
  kingRank: number,
  color: "w" | "b",
): number {
  const dir = color === "w" ? 1 : -1;
  const shieldRank = kingRank + dir;
  let score = 0;
  for (const df of [-1, 0, 1]) {
    const f = kingFile + df;
    if (f < 0 || f > 7) continue;
    let pawnOnFile = false;
    let shieldPawn = false;
    for (let r = 0; r < 8; r++) {
      const p = board[7 - r]![f]; // board row 0 = rank 8
      if (p && p.type === "p" && p.color === color) {
        pawnOnFile = true;
        if (r === shieldRank) shieldPawn = true;
      }
    }
    if (shieldPawn) score += KING_SHIELD_BONUS;
    else if (!pawnOnFile) score -= KING_OPEN_FILE_PENALTY;
  }
  return score;
}

const TYPE_IDX: Record<string, number> = { p: 0, n: 1, b: 2, r: 3, q: 4, k: 5 };
const PST_BY_IDX: number[][] = [
  PST_PAWN,
  PST_KNIGHT,
  PST_BISHOP,
  PST_ROOK,
  PST_QUEEN,
  [],
];
const VALUE_BY_IDX = [
  PIECE_VALUES.p!,
  PIECE_VALUES.n!,
  PIECE_VALUES.b!,
  PIECE_VALUES.r!,
  PIECE_VALUES.q!,
  0,
];
/** Per colour (0 = white, 1 = black) and file: bitmask of ranks holding that colour's pawns. */
const pawnRanks = new Uint8Array(16);
const rooks = new Int16Array(32);

/**
 * Static eval in one pass over chess.js's 0x88 board: no allocation, no square
 * strings. Must equal `evaluateReference` exactly (tests enforce it).
 */
export function evaluate(chess: Chess): number {
  const cacheKey = positionKey(chess);
  const cached = evalCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const board = rawBoard(chess);
  pawnRanks.fill(0);
  let score = 0;
  let nonPawn = 0;
  let wKingSq = -1;
  let bKingSq = -1;
  let wBishops = 0;
  let bBishops = 0;
  let rookCount = 0;

  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) {
      sq += 7;
      continue;
    }
    const piece = board[sq];
    if (!piece) continue;
    const t = TYPE_IDX[piece.type]!;
    const rank = 7 - (sq >> 4);
    const file = sq & 7;
    const white = piece.color === "w";
    if (t === 5) {
      if (white) wKingSq = sq;
      else bKingSq = sq;
      continue;
    }
    const idx = white ? rank * 8 + file : (rank * 8 + file) ^ 56;
    const val = VALUE_BY_IDX[t]! + PST_BY_IDX[t]![idx]!;
    score += white ? val : -val;
    if (t === 0) {
      pawnRanks[(white ? 0 : 8) + file]! |= 1 << rank;
    } else {
      nonPawn += VALUE_BY_IDX[t]!;
      if (evalFlags.mobility) {
        const mob = mobility(board, sq, piece.type, white);
        score += white ? mob : -mob;
      }
      if (t === 2) {
        if (white) wBishops++;
        else bBishops++;
      } else if (t === 3) {
        rooks[rookCount++] = sq | (white ? 0x100 : 0);
      }
    }
  }

  const phase = PHASE_MAX > 0 ? Math.min(1, nonPawn / PHASE_MAX) : 0;

  if (evalFlags.pawns) {
    score += pawnStructure(pawnRanks, 0, phase) - pawnStructure(pawnRanks, 1, phase);
  }
  if (evalFlags.pieces) {
    if (wBishops >= 2) score += BISHOP_PAIR;
    if (bBishops >= 2) score -= BISHOP_PAIR;
    for (let i = 0; i < rookCount; i++) {
      const v = rooks[i]!;
      const white = (v & 0x100) !== 0;
      const sq = v & 0xff;
      const act = rookActivity(pawnRanks, white ? 0 : 1, sq & 7, 7 - (sq >> 4));
      score += white ? act : -act;
    }
  }

  if (wKingSq >= 0) {
    const rank = 7 - (wKingSq >> 4);
    const file = wKingSq & 7;
    score += kingPst(rank * 8 + file, phase);
    score += Math.round(fastKingSafety(file, rank, 0) * phase);
  }
  if (bKingSq >= 0) {
    const rank = 7 - (bKingSq >> 4);
    const file = bKingSq & 7;
    score -= kingPst((rank * 8 + file) ^ 56, phase);
    score -= Math.round(fastKingSafety(file, rank, 1) * phase);
  }

  // Side-to-move bonus (tempo); applied after colour flip below.
  const stm = chess.turn() === "w" ? score + TEMPO : 0 - score + TEMPO;
  if (evalCache.size >= EVAL_CACHE_MAX) evalCache.clear();
  evalCache.set(cacheKey, stm);
  return stm;
}

function fastKingSafety(kingFile: number, kingRank: number, side: 0 | 1): number {
  const shieldRank = kingRank + (side === 0 ? 1 : -1);
  let score = 0;
  for (let df = -1; df <= 1; df++) {
    const f = kingFile + df;
    if (f < 0 || f > 7) continue;
    const mask = pawnRanks[side * 8 + f]!;
    if (shieldRank >= 0 && shieldRank <= 7 && (mask >> shieldRank) & 1) {
      score += KING_SHIELD_BONUS;
    } else if (mask === 0) {
      score -= KING_OPEN_FILE_PENALTY;
    }
  }
  return score;
}

/** Straightforward reference implementation, kept to verify `evaluate`. */
export function evaluateReference(chess: Chess): number {
  const turn = chess.turn();
  const phase = gamePhase(chess);
  let score = 0;
  const board = chess.board();
  let wKing: { f: number; r: number } | null = null;
  let bKing: { f: number; r: number } | null = null;

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece) continue;
      const sq = `${String.fromCharCode(97 + f)}${8 - r}` as Square;
      let idx = sqIndex(sq);
      if (piece.color === "b") idx = mirrorIndex(idx);

      let val = PIECE_VALUES[piece.type] ?? 0;
      if (piece.type === "k") {
        val += kingPst(idx, phase);
        if (piece.color === "w") wKing = { f, r: 8 - r };
        else bKing = { f, r: 8 - r };
      } else {
        val += PST[piece.type]?.[idx] ?? 0;
      }
      score += piece.color === "w" ? val : -val;
    }
  }

  // Middlegame king safety matters most; taper with phase.
  if (wKing) {
    score += Math.round(kingSafety(board, wKing.f, wKing.r - 1, "w") * phase);
  }
  if (bKing) {
    score -= Math.round(kingSafety(board, bKing.f, bKing.r - 1, "b") * phase);
  }

  return turn === "w" ? score + TEMPO : 0 - score + TEMPO;
}

function moveScore(m: Move): number {
  let s = 0;
  if (m.captured) {
    s += 10 * (PIECE_VALUES[m.captured] ?? 0) - (PIECE_VALUES[m.piece] ?? 0);
  }
  if (m.promotion) s += PIECE_VALUES[m.promotion] ?? 0;
  return s;
}

function orderedMoves(
  chess: Chess,
  capturesOnly = false,
  generated?: Move[],
): Move[] {
  const all = generated ?? generateMoves(chess);
  const moves = capturesOnly ? all.filter((m) => Boolean(m.captured)) : [...all];
  return moves.sort((a, b) => moveScore(b) - moveScore(a));
}

/** Shared across `suggestMove` calls so a game reuses earlier work. */
const SHARED_TT = new TranspositionTable(16);
const SHARED_ORDERER = new MoveOrderer();

class Searcher {
  nodes = 0;
  private deadline = 0;
  private readonly tt = SHARED_TT;
  private readonly orderer = SHARED_ORDERER;
  private readonly reps = new RepetitionTable();
  /** Minimax transposition cache: (position, depth) -> exact value. */
  private readonly mmTable = new Map<bigint, number>();
  private readonly features: SearchFeatures;
  /** >0 while inside a null-move subtree, where repetition counts are meaningless. */
  private nullDepth = 0;

  constructor(features: Partial<SearchFeatures> = {}) {
    this.features = { ...DEFAULT_FEATURES, ...features };
    setEvalFlags({
      pawns: this.features.evalPawns,
      pieces: this.features.evalPieces,
      mobility: this.features.evalMobility,
    });
  }

  private timedOut(): boolean {
    return Date.now() >= this.deadline;
  }

  private checkTime() {
    if ((this.nodes & 255) === 0 && this.timedOut()) {
      throw new Error("timeout");
    }
  }

  /**
   * Draws that need no move generation: 2-fold (search; includes threefold),
   * fifty-move and insufficient material. Stalemate is detected where the
   * node's move list is built.
   */
  private isCheapDraw(chess: Chess): boolean {
    if (chess.isDrawByFiftyMoves()) return true;
    if (this.nullDepth === 0 && this.reps.atLeast(repHash(chess), 2)) return true;
    return chess.isInsufficientMaterial();
  }

  private pushMove(chess: Chess, m: Move) {
    makeMove(chess, m);
    this.reps.push(repHash(chess));
  }

  /** Make a pseudo-legal move; returns false (nothing made) if it is illegal. */
  private tryPush(chess: Chess, m: Move): boolean {
    if (!tryMakeMove(chess, m)) return false;
    this.reps.push(repHash(chess));
    return true;
  }

  /** True if at least one pseudo-legal move is legal (cheap: usually the first). */
  private hasLegalMove(chess: Chess, moves: Move[]): boolean {
    for (const m of moves) {
      if (tryMakeMove(chess, m)) {
        unmakeMove(chess);
        return true;
      }
    }
    return false;
  }

  private popMove(chess: Chess) {
    this.reps.pop(repHash(chess));
    unmakeMove(chess);
  }

  quiesce(
    chess: Chess,
    alpha: number,
    beta: number,
    qDepth: number,
    moves?: Move[],
  ): number {
    this.nodes++;
    this.checkTime();
    const inCheck = chess.isCheck();
    // In check, stand-pat is illegal: search all evasions (not just captures).
    if (inCheck) {
      const raw = moves ?? generatePseudoMoves(chess);
      let best = -INF;
      let any = false;
      for (const m of this.orderer.ordered(raw, 0, chess.turn())) {
        if (!this.tryPush(chess, m)) continue;
        any = true;
        const score =
          qDepth <= 0
            ? -evaluate(chess)
            : -this.quiesce(chess, -beta, -alpha, qDepth - 1);
        this.popMove(chess);
        if (score > best) best = score;
        if (score > alpha) alpha = score;
        if (alpha >= beta) return alpha;
      }
      return any ? best : -MATE;
    }

    const stand = evaluate(chess);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (qDepth <= 0) return alpha;

    const board = rawBoard(chess);
    const white = chess.turn() === "w";
    for (const m of orderedMoves(chess, true, moves ?? generatePseudoMoves(chess))) {
      // Delta pruning: hopeless captures cannot raise alpha.
      if (this.features.delta) {
        const gain = PIECE_VALUES[m.captured ?? ""] ?? 0;
        if (stand + gain + DELTA_MARGIN <= alpha && !m.promotion) continue;
      }
      // Skip clearly losing captures only when they cannot raise alpha.
      if (
        !m.promotion &&
        seeMove(board, m, white) < 0 &&
        stand + DELTA_MARGIN <= alpha
      ) {
        continue;
      }
      if (!this.tryPush(chess, m)) continue;
      const score = -this.quiesce(chess, -beta, -alpha, qDepth - 1);
      this.popMove(chess);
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
    nullOk = true,
    prevMove: Move | null = null,
  ): number {
    this.nodes++;
    this.checkTime();
    if (this.isCheapDraw(chess)) return 0;

    const origDepth = depth;
    const key = positionKey(chess);
    let entry = this.tt.probe(key);
    if (entry && entry.depth >= origDepth) {
      const score = adjustMateOut(entry.score, ply);
      if (entry.flag === TTFlag.Exact) return score;
      if (entry.flag === TTFlag.Lower && score >= beta) return score;
      if (entry.flag === TTFlag.Upper && score <= alpha) return score;
    }

    const rawMoves = generatePseudoMoves(chess);
    if (!this.hasLegalMove(chess, rawMoves)) return chess.isCheck() ? -MATE + ply : 0;
    const turn = chess.turn();
    const inCheck = chess.isCheck();
    // Extend when in check so we never stand-pat through a check at the leaf.
    let searchDepth = depth;
    if (inCheck) searchDepth = Math.max(searchDepth, 1);
    if (searchDepth <= 0) return this.quiesce(chess, alpha, beta, 5, rawMoves);
    const f = this.features;

    if (
      !inCheck &&
      ply > 0 &&
      Math.abs(beta) < MATE_BOUND &&
      Math.abs(alpha) < MATE_BOUND
    ) {
      const staticEval = evaluate(chess);
      // Razoring: at depth 1, drop into quiescence when far below alpha.
      if (
        f.razor &&
        searchDepth === 1 &&
        staticEval + RAZOR_MARGIN <= alpha
      ) {
        return this.quiesce(chess, alpha, beta, 5, rawMoves);
      }
      if (f.rfp && searchDepth <= 3) {
        if (staticEval - RFP_MARGIN * searchDepth >= beta) {
          return staticEval - RFP_MARGIN * searchDepth;
        }
      }
      if (
        f.nmp &&
        nullOk &&
        searchDepth >= 3 &&
        staticEval >= beta &&
        hasNonPawnMaterial(chess, turn)
      ) {
        const R = 2 + Math.floor(searchDepth / 4);
        const saved = makeNullMove(chess);
        this.nullDepth++;
        let nullScore: number;
        try {
          nullScore = -this.alphabeta(
            chess,
            searchDepth - 1 - R,
            -beta,
            -beta + 1,
            ply + 1,
            false,
            null,
          );
        } finally {
          this.nullDepth--;
          unmakeNullMove(chess, saved);
        }
        if (nullScore >= beta) {
          return nullScore >= MATE_BOUND ? beta : nullScore;
        }
      }
    }

    let ttMove = entry?.bestMove ? findUci(rawMoves, entry.bestMove) : null;
    // Internal iterative deepening when we have no move hint.
    if (!ttMove && !inCheck && searchDepth >= 6) {
      this.alphabeta(chess, searchDepth - 2, alpha, beta, ply, false, prevMove);
      entry = this.tt.probe(key);
      if (entry?.bestMove) ttMove = findUci(rawMoves, entry.bestMove);
    }
    const board = rawBoard(chess);
    const white = turn === "w";
    const seeOf = (m: Move) => seeMove(board, m, white);
    const moves = this.orderer.ordered(rawMoves, ply, turn, ttMove, prevMove, seeOf);
    const staticForFutility =
      !inCheck && searchDepth <= 3 ? evaluate(chess) : 0;

    let best = -INF;
    let bestMove: Move | null = null;
    let flag: TTFlag = TTFlag.Upper;
    let moveIndex = 0;
    for (const m of moves) {
      const quiet = !m.captured && !m.promotion;
      // Forward futility: quiet moves that cannot raise alpha at shallow depth.
      if (
        f.futility &&
        !inCheck &&
        searchDepth <= 3 &&
        quiet &&
        moveIndex > 0 &&
        staticForFutility + (FUTILITY_MARGIN[searchDepth] ?? 500) <= alpha
      ) {
        continue;
      }
      if (!this.tryPush(chess, m)) continue;
      const givesCheck = chess.isCheck();
      let extension = f.checkExt && givesCheck && !inCheck ? 1 : 0;
      // Recapture extension: reply on the same square.
      if (
        extension === 0 &&
        prevMove &&
        m.captured &&
        m.to === prevMove.to &&
        searchDepth <= 6
      ) {
        extension = 1;
      }
      const childDepth = searchDepth - 1 + extension;
      let score: number;
      /** Only full-window / fail-high scores may update bestMove (not fail-low bounds). */
      let usable = true;
      if (moveIndex === 0) {
        // PVS: full window on the first (likely best) move.
        score = -this.alphabeta(chess, childDepth, -beta, -alpha, ply + 1, true, m);
      } else {
        // Late quiet non-checking moves are searched shallower first (LMR).
        let reduction = 0;
        if (
          f.lmr &&
          searchDepth >= 3 &&
          moveIndex >= LMR_FULL_MOVES &&
          !inCheck &&
          !givesCheck &&
          quiet &&
          !this.orderer.isKiller(ply, m) &&
          !this.orderer.isCounter(turn, prevMove, m)
        ) {
          reduction = Math.min(
            1 + Math.floor((Math.log2(moveIndex + 1) * Math.log2(searchDepth)) / 2.2),
            searchDepth - 2,
          );
        }
        // Null window; re-search full window only if it looks like a new PV.
        score = -this.alphabeta(
          chess,
          childDepth - reduction,
          -alpha - 1,
          -alpha,
          ply + 1,
          true,
          m,
        );
        if (reduction > 0 && score > alpha) {
          score = -this.alphabeta(chess, childDepth, -alpha - 1, -alpha, ply + 1, true, m);
        }
        if (score > alpha && score < beta) {
          score = -this.alphabeta(chess, childDepth, -beta, -alpha, ply + 1, true, m);
        } else if (score <= alpha) {
          // Fail-low: score is only an upper bound — do not treat as a new best.
          usable = false;
        }
        // score >= beta: fail-high bound — OK for cutoff / TT move.
      }
      this.popMove(chess);
      moveIndex++;
      if (usable && score > best) {
        best = score;
        bestMove = m;
      }
      if (usable && score > alpha) {
        alpha = score;
        flag = TTFlag.Exact;
      }
      if (usable && alpha >= beta) {
        flag = TTFlag.Lower;
        if (quiet) {
          this.orderer.updateKiller(ply, m);
          this.orderer.updateHistory(turn, m, searchDepth);
          this.orderer.updateCounter(turn, prevMove, m);
        }
        break;
      }
    }

    if (best === -INF) best = inCheck ? -MATE + ply : 0;
    this.tt.store(
      key,
      searchDepth,
      adjustMateIn(best, ply),
      flag,
      bestMove ? moveUci(bestMove) : null,
    );
    return best;
  }

  /** Capture-only extension scored by full minimax: stand pat or best capture, no cutoffs. */
  quiesceMinimax(chess: Chess, qDepth: number, moves?: Move[]): number {
    this.nodes++;
    this.checkTime();
    if (chess.isCheck()) {
      const raw = moves ?? generatePseudoMoves(chess);
      let best = -INF;
      let any = false;
      for (const m of orderedMoves(chess, false, raw)) {
        if (!this.tryPush(chess, m)) continue;
        any = true;
        const score =
          qDepth <= 0 ? -evaluate(chess) : -this.quiesceMinimax(chess, qDepth - 1);
        this.popMove(chess);
        if (score > best) best = score;
      }
      return any ? best : -MATE;
    }
    let best = evaluate(chess);
    if (qDepth <= 0) return best;
    const caps = orderedMoves(chess, true, moves ?? generatePseudoMoves(chess));
    if (!caps.length) return best;
    const key = this.mmKey(chess, MM_Q_BASE + qDepth);
    const hit = this.mmTable.get(key);
    if (hit !== undefined) return hit;
    for (const m of caps) {
      if (!this.tryPush(chess, m)) continue;
      const score = -this.quiesceMinimax(chess, qDepth - 1);
      this.popMove(chess);
      if (score > best) best = score;
    }
    this.mmStore(key, best);
    return best;
  }

  private mmKey(chess: Chess, tag: number): bigint {
    return (positionKey(chess) << BigInt(8)) | BigInt(tag);
  }

  private mmStore(key: bigint, score: number) {
    if (this.mmTable.size >= MM_TABLE_MAX) this.mmTable.clear();
    this.mmTable.set(key, score);
  }

  /** Plain negamax minimax: every child is searched, nothing is pruned. */
  minimax(chess: Chess, depth: number, ply: number): number {
    this.nodes++;
    this.checkTime();
    if (this.isCheapDraw(chess)) return 0;

    const raw = generatePseudoMoves(chess);
    if (!this.hasLegalMove(chess, raw)) return chess.isCheck() ? -MATE + ply : 0;
    // Match alpha-beta: never stand-pat through check at a leaf.
    let d = depth;
    if (chess.isCheck()) d = Math.max(d, 1);
    if (d <= 0) return this.quiesceMinimax(chess, MINIMAX_QDEPTH, raw);

    // Exact-depth cache: same value as re-searching, so results never change.
    const key = this.mmKey(chess, d);
    const hit = this.mmTable.get(key);
    if (hit !== undefined) return adjustMateOut(hit, ply);

    const moves = orderedMoves(chess, false, raw);
    let best = -INF;
    for (const m of moves) {
      if (!this.tryPush(chess, m)) continue;
      const score = -this.minimax(chess, d - 1, ply + 1);
      this.popMove(chess);
      if (score > best) best = score;
    }
    this.mmStore(key, adjustMateIn(best, ply));
    return best;
  }

  /** Root search with a shared alpha/beta window (aspiration / full). */
  private rootWindow(
    chess: Chess,
    depth: number,
    moves: Move[],
    alpha: number,
    beta: number,
    algorithm: SearchAlgorithm,
  ): {
    best: Move | null;
    score: number;
    scored: { move: Move; score: number }[];
    aborted: boolean;
  } {
    let bestMove: Move | null = moves[0] ?? null;
    let bestScore = -INF;
    let a = alpha;
    const scored: { move: Move; score: number }[] = [];
    let aborted = false;

    let moveIndex = 0;
    for (const m of moves) {
      if (this.timedOut()) {
        aborted = true;
        break;
      }
      this.pushMove(chess, m);
      let score: number;
      let usable = true;
      try {
        if (algorithm === "minimax") {
          score = -this.minimax(chess, depth - 1, 1);
        } else if (moveIndex === 0) {
          score = -this.alphabeta(chess, depth - 1, -beta, -a, 1);
        } else {
          score = -this.alphabeta(chess, depth - 1, -a - 1, -a, 1);
          if (score > a && score < beta) {
            score = -this.alphabeta(chess, depth - 1, -beta, -a, 1);
          } else if (score <= a) {
            usable = false;
          }
        }
      } catch {
        this.popMove(chess);
        aborted = true;
        break;
      }
      this.popMove(chess);
      moveIndex++;
      if (usable) {
        scored.push({ move: m, score });
        if (score > bestScore) {
          bestScore = score;
          bestMove = m;
        }
        if (algorithm === "alphabeta" && score > a) {
          a = score;
          if (a >= beta) break;
        }
      }
    }

    return { best: bestMove, score: bestScore, scored, aborted };
  }

  search(
    chess: Chess,
    depthLimit: number,
    timeMs: number,
    algorithm: SearchAlgorithm = DEFAULT_ALGORITHM,
  ): {
    move: string | null;
    score: number;
    depth: number;
    pv: string[];
    mate: number | null;
  } {
    this.nodes = 0;
    this.deadline = Date.now() + timeMs;
    this.tt.newSearch();
    this.orderer.clear();
    this.reps.seedFrom(chess);
    this.mmTable.clear();
    this.nullDepth = 0;

    let bestMove: Move | null = null;
    let bestScore = 0;
    let reached = 0;
    const maxDepth = Math.min(Math.max(1, depthLimit), MAX_DEPTH);

    // Depth 1 always completes so we never return empty.
    let nearBest: Move[] = [];
    {
      let localBest: Move | null = null;
      let localScore = -INF;
      const scored: { move: Move; score: number }[] = [];
      for (const m of orderedMoves(chess)) {
        this.pushMove(chess, m);
        const score = -evaluate(chess);
        this.popMove(chess);
        scored.push({ move: m, score });
        if (score > localScore) {
          localScore = score;
          localBest = m;
        }
      }
      if (localBest) {
        bestMove = localBest;
        bestScore = localScore;
        reached = 1;
        nearBest = scored
          .filter((s) => s.score >= localScore - NEAR_BEST_CP)
          .map((s) => s.move);
      }
    }

    try {
      for (let d = 2; d <= maxDepth; d++) {
        if (this.timedOut()) break;
        const moves = this.orderer.ordered(
          generateMoves(chess),
          0,
          chess.turn(),
          bestMove,
        );
        if (!moves.length) break;

        let result =
          algorithm === "alphabeta" && d >= 3
            ? this.rootWindow(
                chess,
                d,
                moves,
                bestScore - ASPIRATION_WINDOW,
                bestScore + ASPIRATION_WINDOW,
                algorithm,
              )
            : this.rootWindow(chess, d, moves, -INF, INF, algorithm);

        if (
          algorithm === "alphabeta" &&
          d >= 3 &&
          !result.aborted &&
          result.best &&
          (result.score <= bestScore - ASPIRATION_WINDOW ||
            result.score >= bestScore + ASPIRATION_WINDOW)
        ) {
          // Fail low/high — research with a full window.
          result = this.rootWindow(chess, d, moves, -INF, INF, algorithm);
        }

        // Minimax runs a full window, so scores finished before the timeout are
        // exact. If last iteration's best move is among them, the partial result
        // can only improve on it.
        const partialOk =
          algorithm === "minimax" &&
          result.aborted &&
          bestMove != null &&
          result.scored.some((s) => moveUci(s.move) === moveUci(bestMove!));

        if (result.best && (!result.aborted || partialOk)) {
          bestMove = result.best;
          bestScore = result.score;
          if (!result.aborted) reached = d;
          if (Math.abs(result.score) < MATE - 100) {
            nearBest = result.scored
              .filter((s) => s.score >= result.score - NEAR_BEST_CP)
              .map((s) => s.move);
          } else {
            nearBest = [result.best];
          }
        }
        if (Math.abs(bestScore) >= MATE - 100) break;
      }
    } catch {
      // keep last completed iteration
    }

    if (nearBest.length > 1) {
      bestMove = pickRandom(nearBest);
      // Score stays the batch best so UI doesn't report a weaker line as best.
    }

    let mate: number | null = null;
    if (bestScore >= MATE - 100) {
      mate = Math.max(1, Math.ceil((MATE - bestScore) / 2));
    }
    if (bestScore <= -MATE + 100) {
      mate = -Math.max(1, Math.ceil((MATE + bestScore) / 2));
    }

    const uci = bestMove ? moveUci(bestMove) : null;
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

function clampDepth(depth: number | null | undefined): number | null {
  if (depth == null || !Number.isFinite(depth)) return null;
  const d = Math.floor(depth);
  if (d <= 0) throw new Error("depth must be a positive integer");
  return Math.min(d, MAX_DEPTH);
}

function clampTime(timeMs: number | null | undefined): number {
  const t =
    timeMs == null || !Number.isFinite(timeMs) ? DEFAULT_TIME_MS : Math.floor(timeMs);
  if (t <= 0) throw new Error("time_ms must be a positive integer");
  return Math.min(t, MAX_TIME_MS);
}

export function suggestMove(
  fen: string,
  opts: {
    timeMs?: number | null;
    depth?: number | null;
    useBook?: boolean;
    algorithm?: SearchAlgorithm;
    /** Override alpha-beta selectivity (self-play A/B testing). */
    features?: Partial<SearchFeatures>;
    /** UCI moves from `fen` that built the current position (enables repetition). */
    historyUci?: string[];
  } = {},
): SuggestResult {
  const depth = clampDepth(opts.depth);
  const algorithm: SearchAlgorithm =
    opts.algorithm === "minimax" ? "minimax" : "alphabeta";
  const timeMs = clampTime(opts.timeMs ?? DEFAULT_TIME_MS);
  const historyUci = opts.historyUci ?? [];

  let chess: Chess;
  try {
    chess = boardWithHistory(fen, historyUci);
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
      algorithm,
      depth: 0,
      nodes: 0,
      terminal: terminal ?? "terminal",
    };
  }

  const positionFen = chess.fen();
  if (opts.useBook !== false) {
    const entries = BOOK[bookKey(positionFen)];
    if (entries?.length) {
      const legal: string[] = [];
      for (const uci of entries) {
        const tryMove = applyUciToChess(chess, uci);
        if (tryMove) {
          chess.undo();
          legal.push(uci);
        }
      }
      // Prefer the first (main) book move; diversify only among the rest.
      if (legal.length) {
        const uci = pickBookMove(legal);
        return {
          move: uci,
          score_cp: 15,
          mate: null,
          pv: [uci],
          source: "book",
          algorithm,
          depth: 0,
          nodes: 0,
          terminal: null,
        };
      }
    }
  }

  const searcher = new Searcher(opts.features);
  const result = searcher.search(chess, depth ?? MAX_DEPTH, timeMs, algorithm);
  return {
    move: result.move,
    score_cp: result.score,
    mate: result.mate,
    pv: result.pv,
    source: "search",
    algorithm,
    depth: result.depth,
    nodes: searcher.nodes,
    terminal: null,
  };
}
