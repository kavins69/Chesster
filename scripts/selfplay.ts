/**
 * Self-play A/B test for alpha-beta features.
 *
 *   npx tsx scripts/selfplay.ts --games 20 --time 200 --seed 1 \
 *     --a '{"nmp":true,"lmr":true,"rfp":true}' --b '{"nmp":false,"lmr":false,"rfp":false}'
 *
 * Each random opening is played twice with colours swapped. Prints W/D/L for A
 * and an Elo estimate. Run several seeds in parallel and add the counts.
 */
import {
  applyUciToChess,
  boardWithHistory,
  suggestMove,
  type SearchFeatures,
} from "../lib/engine";

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1]! : fallback;
}

const games = Number(arg("games", "20"));
const timeMs = Number(arg("time", "200"));
let seed = Number(arg("seed", "1"));
const A = JSON.parse(arg("a", "{}")) as Partial<SearchFeatures>;
const B = JSON.parse(arg("b", '{"nmp":false,"lmr":false,"rfp":false}')) as Partial<SearchFeatures>;
const MAX_PLY = Number(arg("maxply", "180"));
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

/** Returns 1 if white wins, -1 if black wins, 0 draw. */
function play(opening: string[], white: Partial<SearchFeatures>, black: Partial<SearchFeatures>): number {
  const history = [...opening];
  const board = boardWithHistory(START, history);
  const streak = { w: 0, b: 0 };
  while (!board.isGameOver() && history.length < MAX_PLY) {
    const side = board.turn();
    const r = suggestMove(START, {
      depth: 16,
      timeMs,
      useBook: false,
      features: side === "w" ? white : black,
      historyUci: history,
    });
    if (!r.move) break;
    streak[side] = r.score_cp >= 800 ? streak[side] + 1 : 0;
    if (streak[side] >= 3) return side === "w" ? 1 : -1;
    applyUciToChess(board, r.move);
    history.push(r.move);
  }
  if (board.isCheckmate()) return board.turn() === "w" ? -1 : 1;
  return 0;
}

let w = 0, d = 0, l = 0;
for (let g = 0; g < games / 2; g++) {
  const opening = randomOpening(6);
  const r1 = play(opening, A, B);
  const r2 = play(opening, B, A);
  for (const s of [r1, -r2]) {
    if (s > 0) w++;
    else if (s < 0) l++;
    else d++;
  }
}
const n = w + d + l;
const score = (w + d / 2) / n;
const elo = score <= 0 || score >= 1 ? NaN : -400 * Math.log10(1 / score - 1);
console.log(JSON.stringify({ w, d, l, n, score: +score.toFixed(3), elo: +elo.toFixed(0) }));
