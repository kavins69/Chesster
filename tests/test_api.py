"""Public API tests."""

from __future__ import annotations

import pytest

from chesster import suggest_move
from chesster.api import SuggestResult


START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"


def test_invalid_fen_raises():
    with pytest.raises(ValueError, match="invalid FEN|illegal"):
        suggest_move("not-a-fen")


def test_depth_must_be_positive():
    with pytest.raises(ValueError, match="depth"):
        suggest_move(START, depth=0)


def test_time_must_be_positive():
    with pytest.raises(ValueError, match="time_ms"):
        suggest_move(START, time_ms=0, use_book=False)


def test_checkmate_terminal():
    # Black is checkmated
    fen = "7k/6Q1/6K1/8/8/8/8/8 b - - 0 1"
    result = suggest_move(fen, use_book=False)
    assert result.move is None
    assert result.terminal == "checkmate"
    assert result.mate == 0


def test_stalemate_terminal():
    fen = "k7/2Q5/1K6/8/8/8/8/8 b - - 0 1"
    result = suggest_move(fen, use_book=False)
    assert result.move is None
    assert result.terminal == "stalemate"


def test_result_fields_and_legal_move():
    result = suggest_move(START, depth=3, use_book=False)
    assert isinstance(result, SuggestResult)
    assert result.source == "search"
    assert result.move is not None
    assert len(result.move) >= 4
    assert result.depth >= 1
    assert result.nodes > 0
    assert result.pv
    assert result.terminal is None


def test_to_dict():
    result = suggest_move(START, use_book=True)
    d = result.to_dict()
    assert "move" in d and "score_cp" in d and "source" in d
