"use client";

import { useCallback, useMemo, useRef, useState, useTransition } from "react";
import { Chess, type Square } from "chess.js";
import { suggestMove, type SuggestResult } from "@/lib/engine";
import {
  engineActionForSide,
  policyForTurn,
  type SidePolicy,
} from "@/lib/sidePolicy";
import styles from "./page.module.css";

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
  if (!r) return "—";
  if (r.mate != null) return r.mate > 0 ? `M${r.mate}` : `M${r.mate}`;
  const cp = r.score_cp / 100;
  return `${cp > 0 ? "+" : ""}${cp.toFixed(2)}`;
}

function applyUci(fen: string, uci: string) {
  const board = cloneChess(fen);
  const move = board.move({
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
    promotion: (uci[4] as "q" | "r" | "b" | "n") || undefined,
  });
  return { board, move };
}

export default function HomePage() {
  const [fenInput, setFenInput] = useState(START_FEN);
  const [gameFen, setGameFen] = useState(START_FEN);
  const [selected, setSelected] = useState<Square | null>(null);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(
    null,
  );
  const [hintMove, setHintMove] = useState<{ from: Square; to: Square } | null>(
    null,
  );
  const [engineThinking, setEngineThinking] = useState(false);
  const [result, setResult] = useState<SuggestResult | null>(null);
  const [status, setStatus] = useState("Your move as White — or ask Chesster.");
  const [you, setYou] = useState<SidePolicy>({ show: false, play: false });
  const [opponent, setOpponent] = useState<SidePolicy>({
    show: false,
    play: true,
  });
  const [depth, setDepth] = useState(4);
  const [pending, startTransition] = useTransition();
  const busyRef = useRef(false);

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

  const runEngineForFen = useCallback(
    async (
      fen: string,
      overrides?: { you?: SidePolicy; opponent?: SidePolicy },
    ) => {
      if (busyRef.current) return;
      const board = cloneChess(fen);
      if (board.isGameOver()) return;

      const youPolicy = overrides?.you ?? you;
      const oppPolicy = overrides?.opponent ?? opponent;
      const policy = policyForTurn(board.turn(), youPolicy, oppPolicy);
      const action = engineActionForSide(policy);
      if (action === "none") return;

      busyRef.current = true;
      setEngineThinking(true);
      setStatus("Chesster is thinking…");
      await new Promise((r) => setTimeout(r, 0));

      try {
        const data = suggestMove(fen, {
          depth,
          timeMs: 400 + depth * 450,
          useBook: true,
        });
        setResult(data);

        if (!data.move) {
          setHintMove(null);
          setStatus(data.terminal ? `Terminal: ${data.terminal}` : "No move");
          return;
        }

        const from = data.move.slice(0, 2) as Square;
        const to = data.move.slice(2, 4) as Square;
        const sideLabel = board.turn() === "w" ? "You" : "Opponent";

        if (action === "play") {
          const { board: next, move } = applyUci(fen, data.move);
          if (!move) {
            setStatus("Engine move was illegal.");
            return;
          }
          const nextFen = next.fen();
          setGameFen(nextFen);
          setFenInput(nextFen);
          setLastMove({ from: move.from, to: move.to });
          setHintMove(policy.show ? { from, to } : null);
          setSelected(null);

          if (next.isCheckmate()) {
            setStatus(
              board.turn() === "w"
                ? "Checkmate — you (Chesster) win."
                : "Checkmate — Chesster wins.",
            );
            return;
          }
          if (next.isDraw()) {
            setStatus("Draw.");
            return;
          }

          setStatus(
            policy.show
              ? `${sideLabel}: Chesster played ${data.move} (shown).`
              : `${sideLabel}: Chesster played ${data.move}.`,
          );

          busyRef.current = false;
          setEngineThinking(false);
          await runEngineForFen(nextFen, {
            you: youPolicy,
            opponent: oppPolicy,
          });
          return;
        }

        // show only
        setHintMove({ from, to });
        setStatus(`${sideLabel}: best move ${data.move} (${data.source})`);
      } catch (err) {
        setResult(null);
        setHintMove(null);
        setStatus(err instanceof Error ? err.message : "Engine error");
      } finally {
        busyRef.current = false;
        setEngineThinking(false);
      }
    },
    [depth, opponent, you],
  );

  const onSquareClick = (sq: Square) => {
    if (engineThinking || game.isGameOver()) return;
    // Don't allow manual moves for a side Chesster is set to play.
    const policy = policyForTurn(game.turn(), you, opponent);
    if (policy.play) return;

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
        setHintMove(null);
        if (board.isCheckmate()) {
          setStatus("Checkmate — you win.");
          setResult(null);
          return;
        }
        if (board.isDraw()) {
          setStatus("Draw.");
          return;
        }
        setStatus("Move played.");
        void runEngineForFen(nextFen);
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
        const fen = c.fen();
        setGameFen(fen);
        setSelected(null);
        setLastMove(null);
        setHintMove(null);
        setResult(null);
        if (c.isGameOver()) {
          setStatus("Loaded a finished position.");
          return;
        }
        setStatus("Position loaded.");
        void runEngineForFen(fen);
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
    setHintMove(null);
    setResult(null);
    setStatus("New game — you are White.");
    void runEngineForFen(START_FEN);
  };

  const suggestNow = () => {
    void (async () => {
      if (busyRef.current || game.isGameOver()) return;
      busyRef.current = true;
      setEngineThinking(true);
      setStatus("Chesster is thinking…");
      await new Promise((r) => setTimeout(r, 0));
      try {
        const data = suggestMove(gameFen, {
          depth,
          timeMs: 400 + depth * 450,
          useBook: true,
        });
        setResult(data);
        if (data.move) {
          setHintMove({
            from: data.move.slice(0, 2) as Square,
            to: data.move.slice(2, 4) as Square,
          });
          setStatus(`Best move: ${data.move} (${data.source})`);
        } else {
          setHintMove(null);
          setStatus(data.terminal ? `Terminal: ${data.terminal}` : "No move");
        }
      } catch (err) {
        setResult(null);
        setHintMove(null);
        setStatus(err instanceof Error ? err.message : "Engine error");
      } finally {
        busyRef.current = false;
        setEngineThinking(false);
      }
    })();
  };

  return (
    <main className={styles.shell}>
      <header className={styles.hero}>
        <h1 className={styles.brand}>Chesster</h1>
        <p className={styles.lede}>
          Play a move or drop a FEN — Chesster answers with its best line.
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
                const isHint =
                  hintMove && (hintMove.from === sq || hintMove.to === sq);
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
                      isHint ? styles.hint : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => onSquareClick(sq)}
                    aria-label={sq}
                  >
                    {piece ? (
                      <span
                        className={
                          piece.color === "w"
                            ? styles.whitePiece
                            : styles.blackPiece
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
              <button
                type="button"
                className={styles.btn}
                onClick={loadFen}
                disabled={pending}
              >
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
            <p className={styles.meta}>
              Depth {depth} · deeper is stronger & slower
            </p>
          </div>

          <div className={styles.panelBlock}>
            <h2 className={styles.panelTitle}>You (White)</h2>
            <p className={styles.meta}>What Chesster does on your turns</p>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={you.show}
                onChange={(e) => {
                  const next = { ...you, show: e.target.checked };
                  setYou(next);
                  void runEngineForFen(gameFen, { you: next });
                }}
              />
              Show best move
            </label>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={you.play}
                onChange={(e) => {
                  const next = { ...you, play: e.target.checked };
                  setYou(next);
                  void runEngineForFen(gameFen, { you: next });
                }}
              />
              Make best move
            </label>
          </div>

          <div className={styles.panelBlock}>
            <h2 className={styles.panelTitle}>Opponent (Black)</h2>
            <p className={styles.meta}>What Chesster does on their turns</p>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={opponent.show}
                onChange={(e) => {
                  const next = { ...opponent, show: e.target.checked };
                  setOpponent(next);
                  void runEngineForFen(gameFen, { opponent: next });
                }}
              />
              Show best move
            </label>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={opponent.play}
                onChange={(e) => {
                  const next = { ...opponent, play: e.target.checked };
                  setOpponent(next);
                  void runEngineForFen(gameFen, { opponent: next });
                }}
              />
              Make best move
            </label>
          </div>

          <div className={styles.panelBlock}>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={engineThinking}
                onClick={suggestNow}
              >
                {engineThinking ? "Thinking…" : "Suggest best move now"}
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
