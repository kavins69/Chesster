/**
 * Chesster as a UCI engine, so it can play in cutechess-cli / fastchess / any GUI.
 *
 *   npx tsx scripts/uci.ts
 *
 * Example (cutechess-cli):
 *   cutechess-cli -engine name=Chesster cmd=npx arg=tsx arg=scripts/uci.ts proto=uci \
 *                 -engine name=SF cmd=stockfish proto=uci option.UCI_LimitStrength=true option.UCI_Elo=1500 \
 *                 -each tc=1+0.05 -rounds 50 -games 2 -repeat -concurrency 2
 */
import { createInterface } from "node:readline";
import { suggestMove } from "../lib/engine";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
let startFen = START;
let moves: string[] = [];
let useBook = false;

function parseGo(tokens: string[]): { timeMs: number; depth: number | undefined } {
  const get = (k: string): number | undefined => {
    const i = tokens.indexOf(k);
    return i >= 0 ? Number(tokens[i + 1]) : undefined;
  };
  const depth = get("depth");
  const movetime = get("movetime");
  const whiteToMove = moves.length % 2 === (startFen.split(" ")[1] === "b" ? 1 : 0);
  const left = get(whiteToMove ? "wtime" : "btime");
  const inc = get(whiteToMove ? "winc" : "binc") ?? 0;
  const movesToGo = get("movestogo") ?? 30;
  if (movetime !== undefined) return { timeMs: movetime, depth };
  if (left !== undefined) return { timeMs: Math.max(20, Math.min(left / movesToGo + inc * 0.8, left * 0.5)), depth };
  return { timeMs: depth ? 4000 : 1000, depth };
}

function setPosition(tokens: string[]): void {
  const mi = tokens.indexOf("moves");
  const head = mi >= 0 ? tokens.slice(1, mi) : tokens.slice(1);
  startFen = head[0] === "startpos" ? START : head.slice(1).join(" ");
  moves = mi >= 0 ? tokens.slice(mi + 1) : [];
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const t = line.trim().split(/\s+/);
  switch (t[0]) {
    case "uci":
      console.log("id name Chesster");
      console.log("id author Chesster");
      console.log("option name UseBook type check default false");
      console.log("uciok");
      break;
    case "isready":
      console.log("readyok");
      break;
    case "setoption": {
      const name = t.slice(t.indexOf("name") + 1, t.indexOf("value")).join(" ");
      const value = t[t.indexOf("value") + 1];
      if (name === "UseBook") useBook = value === "true";
      break;
    }
    case "ucinewgame":
      startFen = START;
      moves = [];
      break;
    case "position":
      setPosition(t);
      break;
    case "go": {
      const { timeMs, depth } = parseGo(t);
      const r = suggestMove(startFen, { timeMs, depth, useBook, historyUci: moves });
      const score = r.mate !== null ? `mate ${r.mate}` : `cp ${r.score_cp}`;
      console.log(`info depth ${r.depth} score ${score} nodes ${r.nodes} pv ${r.pv.join(" ")}`);
      console.log(`bestmove ${r.move ?? "0000"}`);
      break;
    }
    case "quit":
      process.exit(0);
  }
});
