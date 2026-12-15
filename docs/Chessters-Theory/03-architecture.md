# Architecture map

How the theory maps onto the repository.

## Pipeline

```
FEN / Board
    │
    ▼
┌─────────────┐     hit?      ┌──────────────┐
│ OpeningBook │──────────────►│ SuggestResult│
└─────────────┘               └──────────────┘
    │ miss
    ▼
┌─────────────────────────────────────────────┐
│ Search (iterative deepening + αβ + quiesce) │
│   • move order, killers, history            │
│   • transposition table                     │
│   • Evaluate (material, PST, structure…)    │
│   • SEE on captures                         │
└─────────────────────────────────────────────┘
    │
    ▼
Best move (UCI) + score + principal variation
```

## Module map (Python)

| Concern | Owner |
|---------|--------|
| Rules, FEN, legal moves, check, game-over | [`python-chess`](https://python-chess.readthedocs.io/) |
| Public API `suggest_move` | `chesster/api.py` |
| Opening theory | `chesster/book.py` |
| Iterative deepening, αβ, quiescence, time | `chesster/search.py` |
| TT move / MVV-LVA / killers / history | `chesster/move_order.py` |
| Transposition table (Zobrist) | `chesster/tt.py` |
| Static evaluation | `chesster/eval.py` |
| Capture exchange net | `chesster/see.py` |
| CLI | `chesster/cli.py` |

## Strength levers

```
Better move order  →  more pruning  →  deeper search in same time
Better eval        →  correct preference among quiet positions
Quiescence + SEE   →  fewer tactical hallucinations
TT + iterative deepening → reuse + always have a move if time runs out
Book               →  skip reinventing opening theory
```

## Web vs Python

| Surface | Engine | Notes |
|---------|--------|-------|
| CLI / library | `chesster/` | Full classical stack |
| GitHub Pages UI | `lib/engine.ts` | Same ideas, shallower depth/time, runs in-browser |

The live site is a **static** Next.js export; the TypeScript engine runs entirely in the browser (no server search).

## Public API shape

```python
from chesster import suggest_move

result = suggest_move(
    fen,
    time_ms=2000,   # soft budget (ignored if depth set)
    depth=None,     # if set, search exactly this deep
    use_book=True,
)
# result.move, result.score_cp, result.mate, result.pv, result.source, ...
```

## Further reading

- [High-level overview](01-high-level.md)
- [Mathematical examples](02-mathematical-examples.md)
- Design spec: `docs/superpowers/specs/2026-12-15-chesster-best-move-engine-design.md`
