"""CLI entrypoint: ``chesster suggest "<FEN>" --time 2000``."""

from __future__ import annotations

import argparse
import json
import sys

from chesster.api import suggest_move


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="chesster",
        description="Chesster classical chess engine — suggest the next best move.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    suggest = sub.add_parser("suggest", help="Suggest best move for a FEN position")
    suggest.add_argument("fen", help="Position in FEN notation")
    suggest.add_argument(
        "--time",
        type=int,
        default=2000,
        dest="time_ms",
        help="Time budget in milliseconds (default: 2000)",
    )
    suggest.add_argument(
        "--depth",
        type=int,
        default=None,
        help="Fixed search depth (overrides --time)",
    )
    suggest.add_argument(
        "--no-book",
        action="store_true",
        help="Disable opening book",
    )
    suggest.add_argument(
        "--book",
        type=str,
        default=None,
        help="Path to Polyglot .bin or JSON opening book",
    )
    suggest.add_argument(
        "--json",
        action="store_true",
        help="Emit machine-readable JSON",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.command == "suggest":
        try:
            result = suggest_move(
                args.fen,
                time_ms=None if args.depth is not None else args.time_ms,
                depth=args.depth,
                use_book=not args.no_book,
                book_path=args.book,
            )
        except ValueError as exc:
            print(f"error: {exc}", file=sys.stderr)
            return 2

        if args.json:
            print(json.dumps(result.to_dict(), indent=2))
        else:
            move = result.move or "(none)"
            parts = [
                f"move: {move}",
                f"score_cp: {result.score_cp}",
                f"source: {result.source}",
                f"depth: {result.depth}",
                f"nodes: {result.nodes}",
            ]
            if result.mate is not None:
                parts.append(f"mate: {result.mate}")
            if result.terminal:
                parts.append(f"terminal: {result.terminal}")
            if result.pv:
                parts.append(f"pv: {' '.join(result.pv)}")
            print("\n".join(parts))
        return 0

    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
