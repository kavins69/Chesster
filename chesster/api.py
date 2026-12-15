"""Public library API: ``suggest_move``."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Literal

import chess

from chesster.book import OpeningBook
from chesster.search import Engine

Source = Literal["book", "search"]


@dataclass(frozen=True)
class SuggestResult:
    move: str | None
    score_cp: int
    mate: int | None
    pv: list[str]
    source: Source
    depth: int
    nodes: int
    terminal: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _terminal_reason(board: chess.Board) -> str | None:
    if board.is_checkmate():
        return "checkmate"
    if board.is_stalemate():
        return "stalemate"
    if board.is_insufficient_material():
        return "insufficient"
    if board.is_seventyfive_moves():
        return "seventyfive"
    if board.is_fivefold_repetition():
        return "fivefold"
    if board.can_claim_fifty_moves():
        return "fifty"
    if board.can_claim_threefold_repetition():
        return "threefold"
    return None


def suggest_move(
    fen: str,
    *,
    time_ms: int | None = 2000,
    depth: int | None = None,
    use_book: bool = True,
    book_path: str | None = None,
    engine: Engine | None = None,
) -> SuggestResult:
    """Suggest the next best move for a FEN position.

    Parameters
    ----------
    fen:
        Position in FEN notation.
    time_ms:
        Soft time budget in milliseconds (ignored when ``depth`` is set).
        Defaults to 2000.
    depth:
        If set, search exactly to this depth (time ignored).
    use_book:
        Consult the opening book before searching.
    book_path:
        Optional path to a Polyglot ``.bin`` or JSON book.
    engine:
        Optional reusable ``Engine`` instance (keeps TT warm across calls).
    """
    if depth is not None and depth <= 0:
        raise ValueError("depth must be a positive integer")
    if depth is None:
        limit = 2000 if time_ms is None else time_ms
        if limit <= 0:
            raise ValueError("time_ms must be a positive integer")

    try:
        board = chess.Board(fen)
    except ValueError as exc:
        raise ValueError(f"invalid FEN: {exc}") from exc

    if not board.is_valid():
        raise ValueError("illegal FEN: inconsistent position")

    terminal = _terminal_reason(board)
    if board.outcome(claim_draw=True) is not None or not any(board.legal_moves):
        mate = None
        score = 0
        if board.is_checkmate():
            mate = 0
            score = -30_000
        term = terminal or "terminal"
        return SuggestResult(
            move=None,
            score_cp=score,
            mate=mate,
            pv=[],
            source="search",
            depth=0,
            nodes=0,
            terminal=term,
        )

    if use_book:
        book = OpeningBook(book_path)
        book_move = book.pick_move(board)
        if book_move is not None:
            return SuggestResult(
                move=book_move.uci(),
                score_cp=0,
                mate=None,
                pv=[book_move.uci()],
                source="book",
                depth=0,
                nodes=0,
                terminal=None,
            )

    eng = engine or Engine()
    result = eng.search(board, time_ms=time_ms, depth=depth)
    pv_uci = [m.uci() for m in result.pv]
    move_uci = result.move.uci() if result.move else None

    # Mate distance from search is already from STM
    mate = result.mate
    score = result.score
    # Clamp display score for mate
    if mate is not None and mate > 0:
        score = 30_000 - (mate * 2 - 1) if score > 0 else score
    elif mate is not None and mate < 0:
        score = -30_000 - (mate * 2 + 1) if score < 0 else score

    return SuggestResult(
        move=move_uci,
        score_cp=score,
        mate=mate,
        pv=pv_uci if pv_uci else ([move_uci] if move_uci else []),
        source="search",
        depth=result.depth,
        nodes=result.nodes,
        terminal=None,
    )
