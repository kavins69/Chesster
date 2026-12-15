# Chesster

Classical **alpha-beta** chess engine in pure Python. Given a FEN, it returns the next best move (UCI), score, and principal variation.

## Features

- Rules via [`python-chess`](https://python-chess.readthedocs.io/)
- Iterative deepening + alpha-beta + quiescence (checks in qsearch)
- Null-move pruning, LMR, reverse futility, aspiration windows, SEE capture pruning
- Transposition table, MVV-LVA / killers / history / promotions move ordering
- Hand-tuned evaluation (material, PST, mobility, pawns, king safety, rook files, outposts)
- Opening book (`data/book/starter.json` or Polyglot `.bin`)
- CLI + library API; Docker / Dev Container / GitHub Actions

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
```

### GitHub Container Registry (GHCR)

After the repo is mirrored to GitHub (`kavins69/Chesster`), pushes to `main` publish:

```bash
docker pull ghcr.io/kavins69/chesster:latest
docker run --rm ghcr.io/kavins69/chesster:latest
```

If the package is private, log in first:

```bash
echo $GH_TOKEN | docker login ghcr.io -u USERNAME --password-stdin
```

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
