"""CLI smoke tests."""

from __future__ import annotations

import json
import subprocess
import sys


START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"


def test_cli_suggest_json():
    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "chesster.cli",
            "suggest",
            START,
            "--time",
            "200",
            "--json",
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    data = json.loads(proc.stdout)
    assert data["move"]
    assert data["source"] in {"book", "search"}


def test_cli_invalid_fen():
    proc = subprocess.run(
        [sys.executable, "-m", "chesster.cli", "suggest", "bad-fen"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 2
