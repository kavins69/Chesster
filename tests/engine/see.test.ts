import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { generatePseudoMoves, rawBoard } from "../../lib/fastMoves";
import { seeMove } from "../../lib/see";

function see(fen: string, from: string, to: string): number {
  const c = new Chess(fen);
  const m = generatePseudoMoves(c).find((x) => x.from === from && x.to === to);
  assert.ok(m, `${from}${to} missing in ${fen}`);
  return seeMove(rawBoard(c), m!, c.turn() === "w");
}

test("SEE: free capture is positive", () => {
  assert.equal(see("4k3/8/8/8/4p3/8/8/4R1K1 w - - 0 1", "e1", "e4"), 100);
});

test("SEE: capture of protected pawn by rook is negative", () => {
  assert.ok(see("4k3/3p4/4p3/8/8/8/8/4R1K1 w - - 0 1", "e1", "e6") < 0);
});

test("SEE: capture of knight-protected pawn by rook is negative", () => {
  assert.ok(see("4k3/8/8/1n6/3p4/8/8/3RK3 w - - 0 1", "d1", "d4") < 0);
});
