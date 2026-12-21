# Chesster

Classical **alpha-beta** chess engine in pure Python, plus a playable in-browser web app.

- **Repository:** https://github.com/kavins69/Chesster
- **Live web app:** https://chesster.chilligamez.com/
- **Admin:** https://chesster.chilligamez.com/admin/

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

Pushes to `main` build the static export and deploy it to Cloudflare Workers. The GitHub Actions workflow needs repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The token needs permission to edit Workers, and to attach the custom domain `chesster.chilligamez.com` on the `chilligamez.com` zone. Until that domain is attached, the same deploy is also available on the Worker's `workers.dev` URL.

The public page (`/`) is the customer game: you play White, Chesster plays Black, and the page shows the board, whose turn it is, captured pieces, and the move list. Undo, resign, and new game are on that page. Search details, algorithm choice, FEN, and engine scores stay off the public page. The full control panel is at `/admin/` and asks for an admin sign-in. Default credentials are username `admin` and password `chesster`. Override the password hash at build time with `NEXT_PUBLIC_ADMIN_PASSWORD_SHA256`. The site is a static export, so this gate keeps casual visitors off the admin tools; it is not a server-side security boundary. The search runs in the browser (no Python required for the UI). The public board uses the full alpha-beta engine, depth 20, and lets a move search for up to 10 minutes so the depth cap is what stops the search.

Each side (You / Opponent) has its own **Algorithm** picker — **Alpha-beta** (default) or plain **Minimax** (no cutoffs, same eval and move generation; it adds an exact position/depth cache, so its values are identical to uncached minimax, and keeps exact partial results when a search times out). Both use chess.js's internal move generator/make/unmake for speed (the public verbose API builds SAN and FENs per move). Auto play and "Show best move" for a side use that side's choice, so you can pit the two against each other under the same depth and time limits. The TypeScript alpha-beta path uses a transposition table (chess.js Zobrist hash), killer moves and a history heuristic for move ordering, aspiration windows around the previous iteration's score, principal variation search (PVS), null-move pruning, late move reductions, reverse futility pruning, razoring, forward futility pruning, check extensions, and check-aware quiescence with delta pruning and static exchange evaluation (each selective feature is switchable via `features` for A/B testing; `npx tsx scripts/selfplay.ts` plays two feature sets against each other from random openings). Iterative deepening goes up to depth 16, and the transposition table / history heuristic persist across moves in a game. PVS fail-low bounds are not used to pick best moves; the opening book prefers proven main lines (~90% first listed move) with deeper theory coverage (Open Game, Sicilian, QGD/Indian, French, Caro-Kann, English). Evaluation uses correctly oriented piece-square tables (a1=0), middlegame/endgame king PSTs blended by game phase, and a light pawn-shield king-safety term so the king does not wander in the middlegame. The TypeScript evaluation also scores pawn structure (doubled, isolated, protected and passed pawns), the bishop pair and rook activity (open/semi-open files, seventh rank); a piece-mobility term exists too but is off by default because self-play did not show it helping (`evalPawns`, `evalPieces`, `evalMobility` features).

### Benchmarking against a real engine

`scripts/vs-stockfish.ts` plays the TypeScript engine against Stockfish (or any UCI engine) with colours swapped, and prints W/D/L plus an Elo estimate:

```bash
sudo apt-get install stockfish
npx tsx scripts/vs-stockfish.ts --games 20 --time 500 --sf-elo 1320 --book true --openings 0
npx tsx scripts/vs-stockfish.ts --games 20 --time 500 --sf-elo 1320              # random 6-ply openings
npx tsx scripts/vs-stockfish.ts --games 20 --time 200 --sf-depth 4               # full-strength SF, depth cap
```

Other knobs: `--sf-skill 0-20`, `--sf-nodes N`, `--sf-path PATH`, `--book true`, `--openings N`. Run several `--seed` values in parallel and add the counts. `scripts/uci.ts` exposes Chesster as a UCI engine for `cutechess-cli` / GUIs.

Against Stockfish 16 `UCI_LimitStrength` (NNUE off for a fairer classical match; pass `--sf-nnue true` to keep NNUE), from the starting position with the opening book:

| SF `UCI_Elo` | Chesster time | Score (approx.) |
|---|---|---|
| 1400 | 500 ms | 0.93 |
| 1600 | 500 ms | 0.91 |
| 1800 | 500 ms | ~0.75–0.85 |
| **1800** | **2.0–2.5 s** | **≥ 0.90** |

Example: `npx tsx scripts/vs-stockfish.ts --games 20 --time 2000 --sf-time 50 --sf-elo 1800 --book true --openings 0`. Treat Elo as rough: `UCI_Elo` is calibrated to long time controls, and LimitStrength move choice is stochastic.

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
