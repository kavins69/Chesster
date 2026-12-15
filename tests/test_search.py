"""Search: mate puzzles, tactics, golden positions."""

from __future__ import annotations

import chess
import pytest

from chesster.api import suggest_move
from chesster.search import Engine


def test_mate_in_one():
    # White mates with Qh7# (or Qg7# depending) — classic: Kc6, Qa7 vs Ka8? 
    # Standard: white to move mate in 1 — Qf7#
    fen = "r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4"
    # That's Scholar's mate already delivered — Black is checkmated.
    # Use a mate-in-1 for White:
    fen = "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1"
    result = suggest_move(fen, depth=3, use_book=False)
    assert result.move == "e1e8"
    assert result.mate is not None and result.mate == 1


def test_mate_in_two():
    # KRK: 1. Rb7-g7 (or similar) then mate on the 8th rank
    fen = "k7/1R6/1K6/8/8/8/8/8 w - - 0 1"
    result = suggest_move(fen, depth=4, use_book=False)
    assert result.move is not None
    board = chess.Board(fen)
    assert chess.Move.from_uci(result.move) in board.legal_moves
    assert result.mate is not None
    assert result.mate == 2


def test_mate_in_two_forced():
    # 1. Kc7 then Ra5# / similar — forced mate in 2
    fen = "k7/8/1K6/1R6/8/8/8/8 w - - 0 1"
    result = suggest_move(fen, depth=4, use_book=False)
    assert result.move is not None
    assert result.mate is not None
    assert result.mate == 2


def test_prefers_recapture_over_blunder():
    # White queen hanging on d4; Black to move should take it (exd4 or Nxd4)
    fen = "rnbqkbnr/ppp2ppp/8/3pp3/3PQ3/8/PPP2PPP/RNB1KBNR b KQkq - 0 1"
    result = suggest_move(fen, depth=3, use_book=False)
    assert result.move is not None
    # Taking the queen is strongly preferred
    assert result.move in {"d5e4", "b8c6", "g8f6"} or result.score_cp > 0
    board = chess.Board(fen)
    # At least don't leave queen unpunished with a nothing move like a7a6
    assert result.move != "a7a6"


def test_hanging_piece_fix():
    # White to move: black knight hanging on e5 unprotected — take it
    fen = "rnbqkb1r/pppp1ppp/5n2/4N3/4P3/8/PPPP1PPP/RNBQKB1R w KQkq - 0 1"
    # Wait that's white knight on e5. Flip: black knight on e4 hanging
    fen = "rnbqkb1r/pppp1ppp/8/4p3/4n3/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 1"
    result = suggest_move(fen, depth=3, use_book=False)
    assert result.move is not None
    board = chess.Board(fen)
    assert chess.Move.from_uci(result.move) in board.legal_moves
    # Capturing the knight or defending reasonably
    assert result.move in {"f3e5", "f3d4", "d2d3", "b1c3", "d2d4"} or result.score_cp >= -100


def test_golden_fixed_depth_start_without_book():
    result = suggest_move(
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        depth=4,
        use_book=False,
    )
    assert result.move in {"e2e4", "d2d4", "g1f3", "c2c4", "b1c3", "e2e3", "d2d3", "c2c3"}
    assert -80 <= result.score_cp <= 80


def test_engine_search_nodes_increase_with_depth():
    board = chess.Board()
    eng = Engine()
    r2 = eng.search(board, depth=2)
    eng2 = Engine()
    r4 = eng2.search(board, depth=4)
    assert r4.nodes > r2.nodes
    assert r4.depth == 4
