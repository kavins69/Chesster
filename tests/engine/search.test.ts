import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyUciToChess,
  boardWithHistory,
  suggestMove,
  type SearchAlgorithm,
} from "../../lib/engine";

function run(
  fen: string,
  depth: number,
  algorithm: SearchAlgorithm,
  historyUci: string[] = [],
) {
  return suggestMove(fen, {
    depth,
    timeMs: 2500,
    useBook: false,
    algorithm,
    historyUci,
  });
}

test("minimax and alpha-beta agree on score at equal completed depth", () => {
  // Selective search (NMP/LMR/RFP/razor/futility/checkExt) intentionally
  // changes alpha-beta; parity is checked with those off.
  const faithful = {
    nmp: false,
    lmr: false,
    rfp: false,
    razor: false,
    futility: false,
    checkExt: false,
    delta: false,
  };
  const fens = [
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
    "r5k1/5ppp/3p2q1/p2P4/1p6/8/PP3P1P/1R3QK1 w - - 28 43",
    "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
    "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1",
    "k7/1R6/1K6/8/8/8/8/8 w - - 0 1",
  ];
  let compared = 0;
  for (const fen of fens) {
    // Depth 1 is exact (no quiescence window effects). Depth 2+ can differ
    // because alpha-beta quiescence is windowed while minimax is not.
    const mm = suggestMove(fen, {
      depth: 1,
      timeMs: 2500,
      useBook: false,
      algorithm: "minimax",
      features: faithful,
    });
    const ab = suggestMove(fen, {
      depth: 1,
      timeMs: 2500,
      useBook: false,
      algorithm: "alphabeta",
      features: faithful,
    });
    if (mm.depth !== ab.depth) continue;
    compared++;
    assert.equal(mm.score_cp, ab.score_cp, fen);
  }
  assert.ok(compared >= 5, `only compared ${compared} positions`);
});

test("minimax finds mates", () => {
  const m1 = run("6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1", 3, "minimax");
  assert.equal(m1.move, "e1e8");
  assert.equal(m1.mate, 1);
  const m2 = run("k7/1R6/1K6/8/8/8/8/8 w - - 0 1", 4, "minimax");
  assert.equal(m2.mate, 2);
});

test("winning side does not stalemate", () => {
  for (const algorithm of ["alphabeta", "minimax"] as const) {
    const r = run("7k/5Q2/6K1/8/8/8/8/8 w - - 0 1", 3, algorithm);
    assert.ok(r.move);
    const b = boardWithHistory("7k/5Q2/6K1/8/8/8/8/8 w - - 0 1");
    applyUciToChess(b, r.move!);
    assert.ok(!b.isStalemate(), `${algorithm} played ${r.move}`);
  }
});

test("repeated position is scored as a draw using game history", () => {
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const history = ["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"];
  const r = run(start, 2, "alphabeta", history);
  assert.equal(r.terminal, "threefold");
  assert.equal(r.move, null);
});

test("pruning features keep mates and tactics intact", () => {
  const off = { nmp: false, lmr: false, rfp: false };
  const cases: [string, number][] = [
    ["6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1", 3],
    ["k7/1R6/1K6/8/8/8/8/8 w - - 0 1", 4],
    ["7k/5Q2/6K1/8/8/8/8/8 w - - 0 1", 3],
  ];
  for (const [fen, depth] of cases) {
    const on = suggestMove(fen, { depth, timeMs: 2500, useBook: false });
    const base = suggestMove(fen, { depth, timeMs: 2500, useBook: false, features: off });
    assert.equal(on.mate, base.mate, fen);
  }
  // White wins a clean knight: the engine must not miss it with pruning on.
  const win = suggestMove("4k3/8/8/3n4/8/8/3R4/4K3 w - - 0 1", {
    depth: 4,
    timeMs: 2500,
    useBook: false,
  });
  assert.equal(win.move, "d2d5");
});
