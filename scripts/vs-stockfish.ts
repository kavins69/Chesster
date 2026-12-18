/**
 * Play Chesster against Stockfish (or any UCI engine) and estimate Elo.
 *
 *   npx tsx scripts/vs-stockfish.ts --games 20 --time 200 --sf-elo 1500
 *   npx tsx scripts/vs-stockfish.ts --games 20 --time 200 --sf-skill 0 --sf-depth 2
 *
 * Opponent strength (pick one; combine freely):
 *   --sf-elo N      UCI_LimitStrength + UCI_Elo (Stockfish 16 minimum is 1320)
 *   --sf-skill N    Skill Level 0-20
 *   --sf-depth N    fixed search depth        (otherwise the opponent gets --time ms/move)
 *   --sf-nodes N    fixed node budget
 *   --sf-path PATH  engine binary (default: stockfish, or /usr/games/stockfish)
 *   --sf-time MS    Stockfish movetime (default: same as --time)
 *   --sf-nnue true  keep Stockfish NNUE on (default: off for a fairer classical match)
 *
 * Chesster uses --time ms per move. Each random opening is played twice with
 * colours swapped. The Elo printed is Chesster's performance relative to the
 * opponent's *nominal* strength, so it is only meaningful when --sf-elo is
 * used (and even then it is calibrated to Stockfish's own time control).
 * Run several seeds in parallel and add the W/D/L counts.
 */
import { existsSync } from "node:fs";
import { applyUciToChess, boardWithHistory, suggestMove } from "../lib/engine";
import { UciClient, type UciGo } from "./uciClient";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const num = (name: string, fb: number): number => Number(arg(name) ?? fb);

const games = num("games", 20);
const timeMs = num("time", 200);
/** Optional separate movetime for Stockfish (defaults to --time). */
const sfTimeMs = num("sf-time", timeMs);
let seed = num("seed", 1);
const MAX_PLY = num("maxply", 200);
const openPlies = num("openings", 6);
const sfElo = arg("sf-elo");
const sfSkill = arg("sf-skill");
const sfDepth = arg("sf-depth");
const sfNodes = arg("sf-nodes");
const useBook = arg("book") === "1" || arg("book") === "true";
const sfPath = arg("sf-path") ?? (existsSync("/usr/games/stockfish") ? "/usr/games/stockfish" : "stockfish");
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function rand(): number {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
}

function randomOpening(plies: number): string[] {
  const b = boardWithHistory(START);
  const moves: string[] = [];
  for (let i = 0; i < plies; i++) {
    const legal = b.moves({ verbose: true });
    const m = legal[Math.floor(rand() * legal.length)]!;
    b.move(m);
    moves.push(`${m.from}${m.to}${m.promotion ?? ""}`);
  }
  return moves;
}

const sfGo: UciGo = {};
if (sfDepth) sfGo.depth = Number(sfDepth);
if (sfNodes) sfGo.nodes = Number(sfNodes);
if (!sfDepth && !sfNodes) sfGo.movetimeMs = sfTimeMs;

/** Returns 1 if Chesster wins, -1 if it loses, 0 for a draw. */
async function play(sf: UciClient, opening: string[], chessterWhite: boolean): Promise<number> {
  const history = [...opening];
  const board = boardWithHistory(START, history);
  const streak = { chesster: 0, sf: 0 };
  await sf.newGame();
  while (!board.isGameOver() && history.length < MAX_PLY) {
    const chessterToMove = (board.turn() === "w") === chessterWhite;
    let move: string | null;
    let cp: number;
    if (chessterToMove) {
      const r = suggestMove(START, { depth: 16, timeMs, useBook, historyUci: history });
      move = r.move;
      cp = r.mate !== null ? (r.mate >= 0 ? 10000 : -10000) : r.score_cp;
    } else {
      const r = await sf.bestMove("startpos", history, sfGo);
      move = r.move;
      cp = r.info.mate !== null ? (r.info.mate >= 0 ? 10000 : -10000) : (r.info.cp ?? 0);
    }
    if (!move) break;
    const who = chessterToMove ? "chesster" : "sf";
    streak[who] = cp >= 800 ? streak[who] + 1 : 0;
    if (streak[who] >= 3) return who === "chesster" ? 1 : -1;
    applyUciToChess(board, move);
    history.push(move);
  }
  if (board.isCheckmate()) {
    const loserIsWhite = board.turn() === "w";
    return loserIsWhite === chessterWhite ? -1 : 1;
  }
  return 0;
}

async function main(): Promise<void> {
  const useNnue = arg("sf-nnue") === "1" || arg("sf-nnue") === "true";
  const options: Record<string, string | number | boolean> = { Threads: 1, Hash: 16 };
  if (!useNnue) options["Use NNUE"] = false;
  if (sfElo) {
    options.UCI_LimitStrength = true;
    options.UCI_Elo = Number(sfElo);
  }
  if (sfSkill) options["Skill Level"] = Number(sfSkill);
  const sf = await UciClient.start(sfPath, options);

  let w = 0, d = 0, l = 0;
  for (let g = 0; g < games / 2; g++) {
    const opening = randomOpening(openPlies);
    for (const white of [true, false]) {
      const s = await play(sf, opening, white);
      if (s > 0) w++;
      else if (s < 0) l++;
      else d++;
    }
  }
  sf.quit();

  const n = w + d + l;
  const score = (w + d / 2) / n;
  const elo = score <= 0 || score >= 1 ? NaN : -400 * Math.log10(1 / score - 1);
  const opp = sfElo ? Number(sfElo) : null;
  console.log(
    JSON.stringify({
      w, d, l, n,
      score: +score.toFixed(3),
      eloDiff: +elo.toFixed(0),
      oppElo: opp,
      chessterElo: opp !== null && Number.isFinite(elo) ? Math.round(opp + elo) : null,
    }),
  );
}

void main();
