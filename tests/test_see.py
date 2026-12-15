"""Static exchange evaluation tests."""

from __future__ import annotations

import chess

from chesster.see import see


def test_winning_capture_positive():
    # White QxP on unprotected pawn (not adjacent to black king)
    board = chess.Board("4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1")
    move = chess.Move.from_uci("d1d5")
    assert see(board, move) == 100


def test_protected_pawn_losing_queen_capture():
    # King protects e7 — Qxe7 loses the queen
    board = chess.Board("4k3/4p3/8/8/8/8/8/3QK3 w - - 0 1")
    move = chess.Move.from_uci("d1e7")
    assert see(board, move) < 0


def test_hanging_queen_capture_huge():
    board = chess.Board("4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1")
    move = chess.Move.from_uci("d1d5")
    assert see(board, move) >= 800


def test_non_capture_zero():
    board = chess.Board()
    move = chess.Move.from_uci("e2e4")
    assert see(board, move) == 0
