import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { evaluate, evaluateReference } from "../../lib/engine";

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

test("fast evaluate equals the reference implementation on random games", () => {
  const rand = lcg(12345);
  let checked = 0;
  for (let g = 0; g < 150; g++) {
    const c = new Chess();
    for (let ply = 0; ply < 160 && !c.isGameOver(); ply++) {
      assert.equal(evaluate(c), evaluateReference(c), c.fen());
      checked++;
      const moves = c.moves();
      c.move(moves[Math.floor(rand() * moves.length)]!);
    }
  }
  assert.ok(checked > 5000, `checked ${checked}`);
});

test("evaluate is symmetric between colours", () => {
  const a = new Chess("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1");
  const b = new Chess("rnbqkbnr/pppp1ppp/8/4p3/8/8/PPPPPPPP/RNBQKBNR w KQkq e6 0 1");
  assert.equal(evaluate(a), evaluate(b));
});
