"""Transposition table tests."""

from __future__ import annotations

from chesster.tt import TTFlag, TranspositionTable


def test_store_probe_round_trip():
    tt = TranspositionTable(size_mb=1)
    key = 0xDEADBEEFCAFEBABE
    tt.store(key, depth=5, score=42, flag=TTFlag.EXACT, best_move="e2e4")
    entry = tt.probe(key)
    assert entry is not None
    assert entry.depth == 5
    assert entry.score == 42
    assert entry.flag == TTFlag.EXACT
    assert entry.best_move == "e2e4"


def test_probe_miss():
    tt = TranspositionTable(size_mb=1)
    assert tt.probe(12345) is None


def test_clear():
    tt = TranspositionTable(size_mb=1)
    tt.store(99, 3, 10, TTFlag.LOWER, "a2a3")
    tt.clear()
    assert tt.probe(99) is None
