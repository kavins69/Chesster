# Chesster

Classical **alpha-beta** chess engine in pure Python. Given a FEN, it returns the next best move (UCI), score, and principal variation.

- **Home (Cursor Origin):** https://cursor.com/codebase/kavin-r/Chesster
- **GitHub mirror:** https://github.com/kavins69/Chesster
- **Live app:** https://chesster.apps.grok.bot

## Features

- Rules via [`python-chess`](https://python-chess.readthedocs.io/)
- Iterative deepening + alpha-beta + quiescence (checks in qsearch)
- Null-move pruning, LMR, reverse futility, aspiration windows, SEE capture pruning
- Transposition table, MVV-LVA / killers / history / promotions move ordering
- Hand-tuned evaluation (material, PST, mobility, pawns, king safety, rook files, outposts)
- Opening book (`data/book/starter.json` or Polyglot `.bin`)
- CLI + library API; Docker / Dev Container (runs fully in Cursor)
- Playable web app (Next.js UI calling the Python engine)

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

## Docker (in Cursor / local)

```bash
docker build -t chesster .
docker run --rm chesster
docker run --rm chesster chesster suggest "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" --time 1000
docker run --rm chesster pytest
```

## Web app

```bash
pip install -e .
npm install
npm run dev
# open http://127.0.0.1:3456
```

Play vs engine on the board, or paste a FEN and ask for the best move.

## Publish (Cursor App)

Merges into `main` on GitHub run [Publish Cursor App](.github/workflows/publish-cursor-app.yml), which starts a Cursor Cloud Agent to republish https://chesster.apps.grok.bot.

1. Create an API key at [Cursor Dashboard → Integrations](https://cursor.com/dashboard?tab=integrations).
2. Add it as repository secret `CURSOR_API_KEY` on https://github.com/kavins69/Chesster (Settings → Secrets and variables → Actions).
3. Merge a PR into `main`, or run the workflow manually (Actions → Publish Cursor App → Run workflow).

Alternative (no GitHub secret): create a [Cursor Automation](https://cursor.com/automations/new) on `kavins69/Chesster` with trigger **Source control: PR merged** (or **Push to branch** `main`) and prompt from `.cursor/publish-app.md`.

## Dev Container

Open this Origin repo in Cursor with the included `.devcontainer/` — it builds from the same `Dockerfile`, then use `pytest` / `chesster suggest "..."`.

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
| `data/book/` | Starter opening book |
| `docs/superpowers/specs/` | Design specification |

<!-- cursor-app-publish-refresh -->
