# Chesster Best-Move Engine — Design Spec

**Date:** 2026-12-15  
**Repo:** `kavin-r/Chesster`  
**Status:** Approved for implementation planning  

## 1. Goal

Build a **Python-only algorithm** that, given a chess position, returns the **next best move** toward winning (or drawing when losing). No playable UI in v1.

The engine must:

- Rely on clear, correct chess rules (via `python-chess`).
- Use search + evaluation to choose strong moves.
- Use opening **theory / lines** (opening book) when the position is known.

## 2. Non-goals (v1)

- Graphical board / human-vs-engine UI
- Wrapping Stockfish or other native engines as the primary brain
- Neural / NNUE training pipeline
- Endgame tablebases (Syzygy) — optional later
- Multiplayer / networking

## 3. Architecture

```
FEN / Board
    │
    ▼
┌─────────────┐     hit?      ┌──────────────┐
│ OpeningBook │──────────────►│ BestMove     │
└─────────────┘               └──────────────┘
    │ miss
    ▼
┌─────────────────────────────────────────────┐
│ Search (iterative deepening + αβ + quiesce) │
│   • move order, killers, history            │
│   • transposition table                     │
│   • Evaluate (material, PST, structure…)    │
└─────────────────────────────────────────────┘
    │
    ▼
Best move (UCI) + score + principal variation
```

**Boundaries**

| Concern | Owner |
|---------|--------|
| Rules, FEN, legal moves, check, game-over | `python-chess` |
| Opening theory | Our `OpeningBook` |
| Search & strength | Our search / TT / move ordering |
| Positional judgment | Our evaluation function |
| Public surface | Library API + thin CLI |

## 4. Approach

**Classical alpha-beta engine** (approved):

- Iterative deepening
- Alpha-beta pruning
- Quiescence search (captures / checks extension at leaves)
- Transposition table (Zobrist hashes from `python-chess`)
- Move ordering: TT move, MVV-LVA captures, killer moves, history heuristic
- Hand-tuned evaluation: material, piece-square tables, mobility, pawn structure, king safety
- Opening book of theory lines (Polyglot `.bin` preferred; compact JSON acceptable for starter book)
- Optional null-move pruning if stable under tests

## 5. Components

| Module | Responsibility |
|--------|----------------|
| `chesster/api.py` | Public API `suggest_move(...)` |
| `chesster/book.py` | Opening book lookup |
| `chesster/search.py` | Iterative deepening, αβ, quiescence, time control |
| `chesster/move_order.py` | Hash / captures / killers / history |
| `chesster/tt.py` | Transposition table |
| `chesster/eval.py` | Static evaluation |
| `chesster/cli.py` | CLI entrypoint for FEN → move |
| `tests/` | pytest suite |
| `data/book/` | Opening book assets |
| `Dockerfile` + `.devcontainer/` | GitHub-compatible container run |

Package layout (planned):

```
chesster/
  __init__.py
  api.py
  book.py
  search.py
  move_order.py
  tt.py
  eval.py
  cli.py
data/book/
tests/
pyproject.toml
Dockerfile
.devcontainer/devcontainer.json
README.md
```

## 6. Public API & data flow

```python
result = suggest_move(
    fen: str,
    *,
    time_ms: int | None = 2000,
    depth: int | None = None,   # if set, search to this depth (time ignored)
    use_book: bool = True,
)
```

**Result fields**

| Field | Type | Meaning |
|-------|------|---------|
| `move` | `str \| None` | Best move in UCI (`e2e4`, `e7e8q`); `None` if terminal |
| `score_cp` | `int` | Centipawns from **side to move** (positive = good for STM) |
| `mate` | `int \| None` | Mate in N for STM if found |
| `pv` | `list[str]` | Principal variation in UCI |
| `source` | `"book" \| "search"` | Where the move came from |
| `depth` | `int` | Completed search depth (0 for book) |
| `nodes` | `int` | Nodes visited (0 for book) |
| `terminal` | `str \| None` | e.g. `checkmate`, `stalemate`, `insufficient` when no move |

**Flow**

1. Parse FEN with `python-chess`; reject illegal FEN.
2. If game already over → `move=None` + terminal reason.
3. If `use_book` and position in book → return book move (`source="book"`).
4. Else iterative deepening until time or depth limit; return best from last **completed** iteration.
5. Scores always from side to move.

**CLI**

```bash
chesster suggest "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" --time 2000
```

## 7. Errors & edge cases

| Case | Behavior |
|------|----------|
| Invalid / illegal FEN | Raise `ValueError` with clear message |
| Checkmate / stalemate / other terminal | `move=None`, set `mate` or `terminal` |
| Book hit but move illegal for FEN | Skip entry; fall through to search |
| Time expires mid-iteration | Keep last fully finished depth’s best move |
| `depth` ≤ 0 or `time_ms` ≤ 0 (when that limit is used) | Raise `ValueError` |
| Tight time on complex positions | Still returns best-so-far (may be shallow) |

## 8. GitHub container support

Yes — v1 ships so the algorithm runs inside a **GitHub-compatible container**:

1. **Dockerfile** — slim `python:3.12` image; install package + deps; default CMD runs CLI help or a smoke `suggest` on start FEN.
2. **Dev Container** — `.devcontainer/devcontainer.json` so **GitHub Codespaces** / VS Code Dev Containers open a ready environment (`pip install -e ".[dev]"`, pytest available).
3. **GitHub Actions** — CI job runs tests **inside** the same Docker image (or `container:` key) so PRs prove the engine works in-container.
4. **Optional GHCR** — publish `ghcr.io/<owner>/chesster:latest` for `docker pull` + `docker run ... suggest "<FEN>"`.

No GUI dependency; container needs only Python + package data (opening book file).

## 9. Testing & success criteria

**Automated (pytest)**

- Eval: material advantage → positive score for side to move.
- TT: store/probe round-trip.
- Search: mate-in-1 / mate-in-2 on known puzzles within time/depth.
- Tactics: prefers recapture / hanging-piece fixes at shallow depth vs blunders.
- Book: known opening FEN → theory move; illegal book line ignored.
- API: invalid FEN raises; terminal positions → `move=None`.
- Golden positions: fixed-depth FEN → expected move or score band.

**Success bar for “strong pure Python” v1**

- Always legal moves (`python-chess`).
- Consistently beats random / greedy-material baseline.
- Solves short forced mates in a few seconds.
- Follows opening theory when book covers the line.
- Runnable via CLI locally and in GitHub container / Codespaces / Actions.

## 10. Tech stack

- Python 3.11+ (container: 3.12)
- `python-chess`
- `pytest`
- Packaging via `pyproject.toml`
- Docker + Dev Containers + GitHub Actions

## 11. Implementation order (high level)

1. Project scaffold + `suggest_move` stub + container/devcontainer skeleton  
2. Evaluation function + unit tests  
3. Alpha-beta + iterative deepening + time control  
4. Quiescence + move ordering + transposition table  
5. Opening book integration  
6. CLI + golden/tactical tests + CI-in-container  
7. Strength tuning pass (weights, extensions) against puzzle set  

Detailed bite-sized tasks belong in the implementation plan (next artifact after this spec is approved as written).
