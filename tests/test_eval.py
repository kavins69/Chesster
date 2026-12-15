"""Evaluation unit tests."""

from __future__ import annotations

import chess

from chesster.eval import evaluate


def test_material_advantage_positive_for_side_to_move():
    # White up a queen, White to move → positive
    board = chess.Board("4k3/8/8/8/8/8/8/3QK3 w - - 0 1")
    assert evaluate(board) > 500

    # Same material, Black to move → negative (bad for Black)
    board = chess.Board("4k3/8/8/8/8/8/8/3QK3 b - - 0 1")
    assert evaluate(board) < -500


def test_equal_start_near_zero():
    board = chess.Board()
    score = evaluate(board)
    assert abs(score) < 50


def test_checkmate_is_losing_for_stm():
    board = chess.Board("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1")
    assert board.is_checkmate()
    assert evaluate(board) <= -30_000


def test_stalemate_is_draw():
    board = chess.Board("k7/2Q5/1K6/8/8/8/8/8 b - - 0 1")
    assert board.is_stalemate()
    assert evaluate(board) == 0
