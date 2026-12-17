import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { evaluate, evaluateReference, setEvalFlags } from "../../lib/engine";

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const OFF = { pawns: false, pieces: false, mobility: false };
const ON = { pawns: true, pieces: true, mobility: true };

/** Swap colours and flip the board vertically. */
function mirrorFen(fen: string): string {
  const [board, turn, castling, ep] = fen.split(" ");
  const rows = board!
    .split("/")
    .reverse()
    .map((r) =>
      [...r]
        .map((ch) => (/[a-z]/.test(ch) ? ch.toUpperCase() : /[A-Z]/.test(ch) ? ch.toLowerCase() : ch))
        .join(""),
    );
  const swap = (x: string) =>
    [...x]
      .map((ch) => (/[a-z]/.test(ch) ? ch.toUpperCase() : ch.toLowerCase()))
      .join("");
  const cast = castling === "-" ? "-" : [...swap(castling!)].sort((a, b) => "KQkq".indexOf(a) - "KQkq".indexOf(b)).join("");
  const epSq = ep === "-" ? "-" : `${ep![0]}${9 - Number(ep![1])}`;
  return `${rows.join("/")} ${turn === "w" ? "b" : "w"} ${cast} ${epSq} 0 1`;
}

test("fast evaluate equals the reference implementation on random games", () => {
  setEvalFlags(OFF);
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
  setEvalFlags(ON);
});

test("full evaluation is colour-symmetric on random games", () => {
  setEvalFlags(ON);
  const rand = lcg(777);
  let checked = 0;
  for (let g = 0; g < 80; g++) {
    const c = new Chess();
    for (let ply = 0; ply < 140 && !c.isGameOver(); ply++) {
      const fen = c.fen();
      assert.equal(evaluate(new Chess(mirrorFen(fen))), evaluate(c), fen);
      checked++;
      const moves = c.moves();
      c.move(moves[Math.floor(rand() * moves.length)]!);
    }
  }
  assert.ok(checked > 3000);
});

test("pawn structure, bishop pair and rook terms point the right way", () => {
  setEvalFlags({ pawns: true, pieces: true, mobility: false });
  const base = "4k3/8/8/8/8/8/8/4K3 w - - 0 1";
  const e = (fen: string) => evaluate(new Chess(fen));
  // passed pawn is worth more than a blocked/non-passed one on the same square
  assert.ok(e("4k3/8/8/P7/8/8/8/4K3 w - - 0 1") > e("4k3/p7/8/P7/8/8/8/4K3 w - - 0 1") + 100);
  // doubled isolated pawns are worse than two connected ones
  assert.ok(e("4k3/8/8/8/8/P7/P7/4K3 w - - 0 1") < e("4k3/8/8/8/8/8/PP6/4K3 w - - 0 1"));
  // bishop pair
  assert.ok(e("4k3/8/8/8/8/8/8/2B1KB2 w - - 0 1") > e("4k3/8/8/8/8/8/8/2B1KN2 w - - 0 1") + 0);
  // rook on an open file beats a rook behind its own pawn
  assert.ok(e("4k3/8/8/8/8/8/P7/R3K3 w - - 0 1") < e("4k3/8/8/8/8/8/1P6/R3K3 w - - 0 1"));
  void base;
  setEvalFlags(ON);
});

test("evaluate is symmetric between colours", () => {
  const a = new Chess("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1");
  const b = new Chess("rnbqkbnr/pppp1ppp/8/4p3/8/8/PPPPPPPP/RNBQKBNR w KQkq e6 0 1");
  assert.equal(evaluate(a), evaluate(b));
});
