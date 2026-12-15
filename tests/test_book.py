"""Opening book tests."""

from __future__ import annotations

import json
from pathlib import Path

import chess
import pytest

from chesster.book import OpeningBook
from chesster.api import suggest_move


START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"


def test_starter_book_covers_start_position():
    book = OpeningBook()
    assert book
    board = chess.Board(START_FEN)
    moves = book.get_moves(board)
    assert moves
    assert all(m in board.legal_moves for m in moves)
    ucis = {m.uci() for m in moves}
    assert "e2e4" in ucis or "d2d4" in ucis


def test_book_suggest_source():
    result = suggest_move(START_FEN, use_book=True, time_ms=100)
    assert result.source == "book"
    assert result.move is not None
    assert result.depth == 0
    assert result.nodes == 0


def test_book_pick_prefers_main_line():
    book = OpeningBook()
    board = chess.Board(START_FEN)
    moves = book.get_moves(board)
    assert len(moves) >= 2
    main = moves[0]
    # Heavy bias toward the first listed theory move.
    samples = [
        book.pick_move(board, rng=__import__("random").Random(i))
        for i in range(200)
    ]
    assert all(m in moves for m in samples)
    main_rate = sum(1 for m in samples if m == main) / len(samples)
    assert main_rate >= 0.8
    # Still allows occasional variety.
    assert len({m.uci() for m in samples}) >= 2


def test_illegal_book_line_ignored(tmp_path: Path):
    # Book lists an illegal move for the start position; must fall through / skip
    book_file = tmp_path / "bad.json"
    key = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -"
    book_file.write_text(json.dumps({key: ["e2e5", "a2a7"]}), encoding="utf-8")
    book = OpeningBook(book_file)
    board = chess.Board(START_FEN)
    assert book.get_moves(board) == []

    result = suggest_move(START_FEN, use_book=True, book_path=str(book_file), depth=2)
    assert result.source == "search"
    assert result.move is not None
