# Chesster

Classical **alpha-beta** chess engine in pure Python, plus a playable in-browser web app.

- **Repository:** https://github.com/kavins69/Chesster
- **Live web app (GitHub Pages):** https://kavins69.github.io/Chesster/

## Features

- Rules via [`python-chess`](https://python-chess.readthedocs.io/)
- Iterative deepening + alpha-beta + quiescence (checks in qsearch)
- Null-move pruning, LMR, reverse futility, aspiration windows, SEE capture pruning
- Transposition table, MVV-LVA / killers / history / promotions move ordering
- Hand-tuned evaluation (material, PST, mobility, pawns, king safety, rook files, outposts)
- Opening book (`data/book/starter.json` or Polyglot `.bin`)
- CLI + library API; Docker / Dev Container
- Playable web app (Next.js static UI with a TypeScript engine port)

## Install

```bash
pip install -e ".[dev]"
```

## Library

```python
from chesster import suggest_move

result = suggest_move(
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    time_ms=2000,
)
print(result.move, result.score_cp, result.pv, result.source)
```

## CLI

```bash
chesster suggest "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" --time 2000
chesster suggest "<FEN>" --depth 6 --no-book --json
```

## Tests

```bash
pytest
```

## Docker

```bash
docker build -t chesster .
docker run --rm chesster
docker run --rm chesster chesster suggest "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" --time 1000
docker run --rm chesster pytest
```

## Web app

```bash
npm install
npm run dev
# open http://127.0.0.1:3456
```

Play vs engine on the board, or paste a FEN and ask for the best move. The search runs in the browser (no Python required for the UI).

Each side (You / Opponent) has its own **Algorithm** picker — **Alpha-beta** (default) or plain **Minimax** (no cutoffs, same eval and move generation; it adds an exact position/depth cache, so its values are identical to uncached minimax, and keeps exact partial results when a search times out). Both use chess.js's internal move generator/make/unmake for speed (the public verbose API builds SAN and FENs per move). Auto play and "Show best move" for a side use that side's choice, so you can pit the two against each other under the same depth and time limits. The TypeScript alpha-beta path uses a transposition table (chess.js Zobrist hash), killer moves and a history heuristic for move ordering, aspiration windows around the previous iteration's score, principal variation search (PVS), null-move pruning, late move reductions and reverse futility pruning (each switchable via `features` for A/B testing; `npx tsx scripts/selfplay.ts` plays two feature sets against each other from random openings). PVS fail-low bounds are not used to pick best moves; the opening book prefers proven main lines (~90% first listed move) with deeper theory coverage (Open Game, Sicilian, QGD/Indian, French, Caro-Kann, English). Evaluation uses correctly oriented piece-square tables (a1=0), middlegame/endgame king PSTs blended by game phase, and a light pawn-shield king-safety term so the king does not wander in the middlegame. The TypeScript evaluation also scores pawn structure (doubled, isolated, protected and passed pawns), the bishop pair and rook activity (open/semi-open files, seventh rank); a piece-mobility term exists too but is off by default because self-play did not show it helping (`evalPawns`, `evalPieces`, `evalMobility` features).

### Benchmarking against a real engine

`scripts/vs-stockfish.ts` plays the TypeScript engine against Stockfish (or any UCI engine) from random openings with colours swapped, and prints W/D/L plus an Elo estimate:

```bash
sudo apt-get install stockfish
npx tsx scripts/vs-stockfish.ts --games 20 --time 200 --sf-elo 1320   # Stockfish's weakest rated setting
npx tsx scripts/vs-stockfish.ts --games 20 --time 200 --sf-depth 4    # full-strength Stockfish capped at depth 4
```

Other opponent knobs: `--sf-skill 0-20`, `--sf-nodes N`, `--sf-path PATH`; run several `--seed` values in parallel and add the counts. `scripts/uci.ts` exposes Chesster as a UCI engine (`npx tsx scripts/uci.ts`), so it also works in `cutechess-cli`, `fastchess` and GUIs. Treat the Elo as rough: `UCI_Elo` is calibrated to long time controls, and depth-limited Stockfish has no fixed rating.

### Deploy (GitHub Pages)

Merges into `main` run [Deploy Pages](.github/workflows/deploy-pages.yml).

One-time repo setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## How it works (theory)

Plain-language + math walkthroughs of search, eval, and pruning:

**[docs/Chessters-Theory/](docs/Chessters-Theory/)** — start with the [high-level overview](docs/Chessters-Theory/01-high-level.md).

## Dev Container

Open this repo in Cursor/VS Code with `.devcontainer/` — it builds from the same `Dockerfile`, then use `pytest` / `chesster suggest "..."`.

## Layout

| Path | Role |
|------|------|
| `chesster/api.py` | `suggest_move` public API |
| `chesster/search.py` | Iterative deepening / αβ / quiescence |
| `chesster/eval.py` | Static evaluation |
| `chesster/tt.py` | Transposition table |
| `chesster/move_order.py` | Move ordering |
| `chesster/see.py` | Static exchange evaluation |
| `chesster/book.py` | Opening book |
| `chesster/cli.py` | CLI |
| `lib/engine.ts` | In-browser TypeScript engine for the web app |
| `app/` | Next.js UI (static export) |
| `data/book/` | Starter opening book |
| `docs/Chessters-Theory/` | High-level + mathematical engine explainers |
| `docs/superpowers/specs/` | Design specification |
