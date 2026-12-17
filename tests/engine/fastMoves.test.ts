import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import {
  boardKey,
  generateMoves,
  generatePseudoMoves,
  makeMove,
  makeNullMove,
  tryMakeMove,
  unmakeMove,
  unmakeNullMove,
} from "../../lib/fastMoves";

const FENS = [
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
  "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
  "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
];

function fastPerft(c: Chess, depth: number): number {
  const moves = generateMoves(c);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) {
    makeMove(c, m);
    n += fastPerft(c, depth - 1);
    unmakeMove(c);
  }
  return n;
}

function publicPerft(c: Chess, depth: number): number {
  const moves = c.moves({ verbose: true });
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) {
    c.move(m);
    n += publicPerft(c, depth - 1);
    c.undo();
  }
  return n;
}

test("fast move generation matches chess.js perft(3) and restores state", () => {
  for (const fen of FENS) {
    const c = new Chess(fen);
    const fen0 = c.fen();
    const key0 = boardKey(c);
    assert.equal(fastPerft(c, 3), publicPerft(new Chess(fen), 3), fen);
    assert.equal(c.fen(), fen0, "fen restored");
    assert.equal(boardKey(c), key0, "hash restored");
  }
});

test("incremental hash after a fast move equals the public-API hash", () => {
  const c = new Chess();
  const m = generateMoves(c)[5]!;
  makeMove(c, m);
  const ref = new Chess();
  ref.move({ from: m.from, to: m.to });
  assert.equal(boardKey(c), boardKey(ref));
});

test("null move flips side in the hash and restores everything on undo", () => {
  const fens = [
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    // en passant square set: the null move must drop its hash contribution
    "rnbqkbnr/ppp1pppp/8/8/3pP3/5N2/PPPP1PPP/RNBQKB1R b KQkq e3 0 3",
    "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
  ];
  for (const fen of fens) {
    const c = new Chess(fen);
    const fen0 = c.fen();
    const key0 = boardKey(c);
    const saved = makeNullMove(c);
    const parts = fen0.split(" ");
    const flipped = new Chess(
      `${parts[0]} ${parts[1] === "w" ? "b" : "w"} ${parts[2]} - 0 1`,
    );
    assert.equal(boardKey(c), boardKey(flipped), `null hash ${fen}`);
    assert.notEqual(boardKey(c), key0);
    unmakeNullMove(c, saved);
    assert.equal(c.fen(), fen0);
    assert.equal(boardKey(c), key0);
  }
});

function lazyPerft(c: Chess, depth: number): number {
  let n = 0;
  for (const m of generatePseudoMoves(c)) {
    if (!tryMakeMove(c, m)) continue;
    n += depth === 1 ? 1 : lazyPerft(c, depth - 1);
    unmakeMove(c);
  }
  return n;
}

test("pseudo-legal generation + lazy legality equals legal perft(3)", () => {
  for (const fen of FENS) {
    const c = new Chess(fen);
    const fen0 = c.fen();
    assert.equal(lazyPerft(c, 3), publicPerft(new Chess(fen), 3), fen);
    assert.equal(c.fen(), fen0);
  }
});
