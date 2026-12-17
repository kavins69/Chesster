import { Chess, type PieceSymbol, type Square } from "chess.js";

/**
 * Lightweight move for search. chess.js's public `moves({ verbose: true })` and
 * `move()` build SAN plus before/after FENs for every move (~25x slower), so the
 * search drives chess.js's internal generator / make / unmake directly. The
 * UI and book code still use the public API.
 */
export type Move = {
  from: Square;
  to: Square;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  internal: unknown;
};

type Internal = {
  from: number;
  to: number;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
};

type Raw = {
  _moves(opts: { legal: boolean }): Internal[];
  _makeMove(move: unknown): void;
  _undoMove(): unknown;
  _epKey(): bigint;
  _turn: "w" | "b";
  _hash: bigint;
};

const SQUARES_0x88: string[] = (() => {
  const out: string[] = new Array(128).fill("");
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      out[rank * 16 + file] = `${"abcdefgh"[file]}${8 - rank}`;
    }
  }
  return out;
})();

export function generateMoves(chess: Chess): Move[] {
  const raw = (chess as unknown as Raw)._moves({ legal: true });
  const out: Move[] = new Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    const m = raw[i]!;
    out[i] = {
      from: SQUARES_0x88[m.from] as Square,
      to: SQUARES_0x88[m.to] as Square,
      piece: m.piece,
      captured: m.captured,
      promotion: m.promotion,
      internal: m,
    };
  }
  return out;
}

export function makeMove(chess: Chess, m: Move): void {
  (chess as unknown as Raw)._makeMove(m.internal);
}

export function unmakeMove(chess: Chess): void {
  (chess as unknown as Raw)._undoMove();
}

/** Zobrist key chess.js maintains incrementally; ignores move counters. */
export function boardKey(chess: Chess): bigint {
  return (chess as unknown as Raw)._hash;
}

/** Zobrist side-to-move key: hash difference of one position with each side to move. */
const SIDE_KEY: bigint =
  boardKey(new Chess("8/8/8/8/8/8/8/K6k w - - 0 1")) ^
  boardKey(new Chess("8/8/8/8/8/8/8/K6k b - - 0 1"));

/**
 * Pass the move. chess.js's null move does not touch the hash on make but flips
 * it on undo, so the hash is set explicitly here. Returns the key to hand back
 * to `unmakeNullMove`. Must not be called while in check.
 */
export function makeNullMove(chess: Chess): bigint {
  const raw = chess as unknown as Raw;
  const saved = raw._hash;
  const epKey = raw._epKey();
  raw._makeMove({ color: raw._turn, from: 0, to: 0, piece: "k", flags: 128 });
  raw._hash = saved ^ epKey ^ SIDE_KEY;
  return saved;
}

export function unmakeNullMove(chess: Chess, saved: bigint): void {
  const raw = chess as unknown as Raw;
  raw._undoMove();
  raw._hash = saved;
}
