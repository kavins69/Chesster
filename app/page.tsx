"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Chess, type Square } from "chess.js";
import styles from "./page.module.css";

type SuggestResult = {
  move: string | null;
  score_cp: number;
  mate: number | null;
  pv: string[];
  source: "book" | "search";
  depth: number;
  nodes: number;
  terminal: string | null;
  error?: string;
};

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const RANKS = [8, 7, 6, 5, 4, 3, 2, 1] as const;
const UNICODE: Record<string, string> = {
  wK: "♔",
  wQ: "♕",
  wR: "♖",
  wB: "♗",
  wN: "♘",
  wP: "♙",
  bK: "♚",
  bQ: "♛",
  bR: "♜",
  bB: "♝",
  bN: "♞",
  bP: "♟",
};

function cloneChess(fen: string) {
  return new Chess(fen);
}

function formatScore(r: SuggestResult | null) {
  if (!r || r.error) return "—";
  if (r.mate != null) return r.mate > 0 ? `M${r.mate}` : `M${r.mate}`;
  const cp = r.score_cp / 100;
  return `${cp > 0 ? "+" : ""}${cp.toFixed(2)}`;
}

export default function HomePage() {
  const [fenInput, setFenInput] = useState(START_FEN);
  const [gameFen, setGameFen] = useState(START_FEN);
  const [selected, setSelected] = useState<Square | null>(null);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(
    null,
  );
  const [engineThinking, setEngineThinking] = useState(false);
  const [result, setResult] = useState<SuggestResult | null>(null);
  const [status, setStatus] = useState("Your move as White — or ask Chesster.");
  const [playVsEngine, setPlayVsEngine] = useState(true);
  const [depth, setDepth] = useState(4);
  const [pending, startTransition] = useTransition();

  const game = useMemo(() => {
    try {
      return cloneChess(gameFen);
    } catch {
      return cloneChess(START_FEN);
    }
  }, [gameFen]);

  const legalTargets = useMemo(() => {
    if (!selected) return new Set<string>();
    return new Set(
      game.moves({ square: selected, verbose: true }).map((m) => m.to),
    );
  }, [game, selected]);

  const askEngine = useCallback(
    async (fen: string, opts?: { autoPlay?: boolean }) => {
      setEngineThinking(true);
      setStatus("Chesster is thinking…");
      try {
        const res = await fetch("/api/suggest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fen,
            depth,
            timeMs: 400 + depth * 450,
            useBook: true,
          }),
        });
        const data = (await res.json()) as SuggestResult;
        if (!res.ok || data.error) {
          setResult(null);
          setStatus(data.error || "Engine error");
          return null;
        }
        setResult(data);
        if (opts?.autoPlay && data.move) {
          const board = cloneChess(fen);
          const move = board.move({
            from: data.move.slice(0, 2) as Square,
            to: data.move.slice(2, 4) as Square,
            promotion: (data.move[4] as "q" | "r" | "b" | "n") || undefined,
          });
          if (move) {
            setGameFen(board.fen());
            setFenInput(board.fen());
            setLastMove({ from: move.from, to: move.to });
            setStatus(
              board.isCheckmate()
                ? "Checkmate — Chesster wins."
                : board.isDraw()
                  ? "Draw."
                  : `Chesster played ${data.move}. Your turn.`,
            );
          }
        } else if (data.move) {
          setStatus(`Best move: ${data.move} (${data.source})`);
        } else {
          setStatus(data.terminal ? `Terminal: ${data.terminal}` : "No move");
        }
        return data;
      } catch {
        setStatus("Could not reach the engine.");
        return null;
      } finally {
        setEngineThinking(false);
      }
    },
    [depth],
  );

  const onSquareClick = (sq: Square) => {
    if (engineThinking || game.isGameOver()) return;
    const piece = game.get(sq);

    if (selected) {
      if (selected === sq) {
        setSelected(null);
        return;
      }
      if (legalTargets.has(sq)) {
        const board = cloneChess(gameFen);
        const move = board.move({
          from: selected,
          to: sq,
          promotion: "q",
        });
        setSelected(null);
        if (!move) return;
        const nextFen = board.fen();
        setGameFen(nextFen);
        setFenInput(nextFen);
        setLastMove({ from: move.from, to: move.to });
        if (board.isCheckmate()) {
          setStatus("Checkmate — you win.");
          setResult(null);
          return;
        }
        if (board.isDraw()) {
          setStatus("Draw.");
          return;
        }
        if (playVsEngine) {
          void askEngine(nextFen, { autoPlay: true });
        } else {
          setStatus("Position updated. Ask for the best move when ready.");
        }
        return;
      }
    }

    if (piece && piece.color === game.turn()) {
      setSelected(sq);
    } else {
      setSelected(null);
    }
  };

  const loadFen = () => {
    startTransition(() => {
      try {
        const c = cloneChess(fenInput.trim());
        setGameFen(c.fen());
        setSelected(null);
        setLastMove(null);
        setResult(null);
        setStatus(
          c.isGameOver()
            ? "Loaded a finished position."
            : "Position loaded. Your move or ask Chesster.",
        );
      } catch {
        setStatus("Invalid FEN.");
      }
    });
  };

  const reset = () => {
    setGameFen(START_FEN);
    setFenInput(START_FEN);
    setSelected(null);
    setLastMove(null);
    setResult(null);
    setStatus("New game — you are White.");
  };

  useEffect(() => {
    // Warm the route once so first click feels snappier
    void fetch("/api/suggest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fen: START_FEN, depth: 1 }),
    }).catch(() => undefined);
  }, []);

  return (
    <main className={styles.shell}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Classical engine · Cursor Origin</p>
        <h1 className={styles.brand}>Chesster</h1>
        <p className={styles.lede}>
          Play a move or drop a FEN — the alpha-beta brain answers with its best
          line.
        </p>
      </header>

      <section className={styles.stage} aria-label="Board and controls">
        <div className={styles.boardWrap}>
          <div
            className={`${styles.board} ${engineThinking ? styles.thinking : ""}`}
            role="grid"
            aria-label="Chessboard"
          >
            {RANKS.map((rank) =>
              FILES.map((file, fileIdx) => {
                const sq = `${file}${rank}` as Square;
                const isDark = (fileIdx + rank) % 2 === 0;
                const piece = game.get(sq);
                const isSel = selected === sq;
                const isTarget = legalTargets.has(sq);
                const isLast =
                  lastMove && (lastMove.from === sq || lastMove.to === sq);
                return (
                  <button
                    key={sq}
                    type="button"
                    role="gridcell"
                    className={[
                      styles.square,
                      isDark ? styles.dark : styles.light,
                      isSel ? styles.selected : "",
                      isTarget ? styles.target : "",
                      isLast ? styles.last : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => onSquareClick(sq)}
                    aria-label={sq}
                  >
                    {piece ? (
                      <span
                        className={
                          piece.color === "w" ? styles.whitePiece : styles.blackPiece
                        }
                      >
                        {UNICODE[`${piece.color}${piece.type.toUpperCase()}`]}
                      </span>
                    ) : null}
                    {fileIdx === 0 ? (
                      <span className={styles.coordRank}>{rank}</span>
                    ) : null}
                    {rank === 1 ? (
                      <span className={styles.coordFile}>{file}</span>
                    ) : null}
                  </button>
                );
              }),
            )}
          </div>
          <p className={styles.status} aria-live="polite">
            {status}
          </p>
        </div>

        <aside className={styles.panel}>
          <div className={styles.panelBlock}>
            <label className={styles.label} htmlFor="fen">
              Position (FEN)
            </label>
            <textarea
              id="fen"
              className={styles.fen}
              value={fenInput}
              onChange={(e) => setFenInput(e.target.value)}
              rows={3}
              spellCheck={false}
            />
            <div className={styles.row}>
              <button type="button" className={styles.btn} onClick={loadFen} disabled={pending}>
                Load FEN
              </button>
              <button type="button" className={styles.btnGhost} onClick={reset}>
                New game
              </button>
            </div>
          </div>

          <div className={styles.panelBlock}>
            <label className={styles.label} htmlFor="depth">
              Search depth
            </label>
            <input
              id="depth"
              className={styles.depth}
              type="range"
              min={2}
              max={6}
              value={depth}
              onChange={(e) => setDepth(Number(e.target.value))}
            />
            <p className={styles.meta}>Depth {depth} · deeper is stronger & slower</p>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={playVsEngine}
                onChange={(e) => setPlayVsEngine(e.target.checked)}
              />
              Engine replies after my move
            </label>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={engineThinking}
                onClick={() => void askEngine(gameFen)}
              >
                {engineThinking ? "Thinking…" : "Suggest best move"}
              </button>
            </div>
          </div>

          <div className={styles.panelBlock}>
            <h2 className={styles.panelTitle}>Engine line</h2>
            {result ? (
              <dl className={styles.stats}>
                <div>
                  <dt>Move</dt>
                  <dd>{result.move ?? "—"}</dd>
                </div>
                <div>
                  <dt>Score</dt>
                  <dd>{formatScore(result)}</dd>
                </div>
                <div>
                  <dt>Source</dt>
                  <dd>{result.source}</dd>
                </div>
                <div>
                  <dt>Depth / nodes</dt>
                  <dd>
                    {result.depth} / {result.nodes}
                  </dd>
                </div>
                <div className={styles.pv}>
                  <dt>PV</dt>
                  <dd>{result.pv?.length ? result.pv.join(" ") : "—"}</dd>
                </div>
              </dl>
            ) : (
              <p className={styles.meta}>No suggestion yet.</p>
            )}
          </div>
        </aside>
      </section>
    </main>
  );
}
