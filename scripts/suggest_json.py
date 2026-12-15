#!/usr/bin/env python3
"""CLI bridge: FEN + options → JSON SuggestResult for the web API."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

# Ensure repo root is on path when run from Next.js
ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from chesster import suggest_move  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("fen")
    parser.add_argument("--time", type=int, default=800)
    parser.add_argument("--depth", type=int, default=None)
    parser.add_argument("--no-book", action="store_true")
    args = parser.parse_args()

    try:
        result = suggest_move(
            args.fen,
            time_ms=None if args.depth is not None else args.time,
            depth=args.depth,
            use_book=not args.no_book,
        )
    except ValueError as exc:
        print(json.dumps({"error": str(exc)}), flush=True)
        return 1

    print(json.dumps(result.to_dict()), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
