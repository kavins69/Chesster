"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { Chess, type Move, type Square } from "chess.js";
import {
  ALGORITHM_LABEL,
  DEFAULT_ALGORITHM,
  suggestMove,
  type SearchAlgorithm,
  type SuggestResult,
} from "@/lib/engine";
import { sideLabel, turnForSide, type SideId } from "@/lib/sidePolicy";
import {
  classifyTargets,
  describeMoveEvent,
  EVENT_TAG_LABEL,
  kingSquare,
  tagsForMove,
  type LastMoveInfo,
} from "@/lib/boardMarks";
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

const ALGORITHMS: SearchAlgorithm[] = ["alphabeta", "minimax"];

const ALGORITHM_HINT: Record<SearchAlgorithm, string> = {
  alphabeta: "Skips branches that cannot change the result — reaches deeper in the same time.",
  minimax: "Searches every branch with no cutoffs — same scoring, many more nodes.",
};

function AlgorithmPicker({
  side,
  value,
  disabled,
  onChange,
}: {
  side: SideId;
  value: SearchAlgorithm;
  disabled: boolean;
  onChange: (next: SearchAlgorithm) => void;
}) {
  const labelId = `algo-${side}`;
  return (
    <div className={styles.algoBlock}>
      <span className={styles.label} id={labelId}>
        Algorithm
      </span>
      <div
        className={styles.segmented}
        role="radiogroup"
        aria-labelledby={labelId}
      >
        {ALGORITHMS.map((algo) => (
          <button
            key={algo}
            type="button"
            role="radio"
            aria-checked={value === algo}
            className={[
              styles.segment,
              value === algo ? styles.segmentOn : "",
            ]
              .filter(Boolean)
              .join(" ")}
            disabled={disabled}
            onClick={() => onChange(algo)}
          >
            {ALGORITHM_LABEL[algo]}
          </button>
        ))}
      </div>
      <p className={styles.algoHint}>{ALGORITHM_HINT[value]}</p>
    </div>
  );
}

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

function lastInfoFromMove(after: Chess, move: Move): LastMoveInfo {
  return {
    from: move.from,
    to: move.to,
    san: move.san,
    tags: tagsForMove(after, move),
  };
}

export default function HomePage() {
  const [fenInput, setFenInput] = useState(START_FEN);
  const [gameFen, setGameFen] = useState(START_FEN);
  const [selected, setSelected] = useState<Square | null>(null);
  const [lastMove, setLastMove] = useState<LastMoveInfo | null>(null);
  const [hintMove, setHintMove] = useState<{ from: Square; to: Square } | null>(
    null,
  );
  const [engineThinking, setEngineThinking] = useState(false);
  const [result, setResult] = useState<SuggestResult | null>(null);
  const [status, setStatus] = useState(
    "Your move as White — turn on Auto play to let Chesster keep moving for a side.",
  );
  const [youAutoPlay, setYouAutoPlay] = useState(false);
  const [opponentAutoPlay, setOpponentAutoPlay] = useState(false);
  const [autoPlayDelaySec, setAutoPlayDelaySec] = useState(1);
  const [youAlgorithm, setYouAlgorithm] =
    useState<SearchAlgorithm>(DEFAULT_ALGORITHM);
  const [opponentAlgorithm, setOpponentAlgorithm] =
    useState<SearchAlgorithm>(DEFAULT_ALGORITHM);
  const [depth, setDepth] = useState(4);
  const [pending, startTransition] = useTransition();
  const busyRef = useRef(false);
  const youAutoRef = useRef(youAutoPlay);
  const opponentAutoRef = useRef(opponentAutoPlay);
  youAutoRef.current = youAutoPlay;
  opponentAutoRef.current = opponentAutoPlay;

  const game = useMemo(() => {
    try {
      return cloneChess(gameFen);
    } catch {
      return cloneChess(START_FEN);
    }
  }, [gameFen]);

  const targets = useMemo(
    () => classifyTargets(game, selected),
    [game, selected],
  );

  const checkedKing = useMemo(() => {
    if (!game.isCheck()) return null;
    return kingSquare(game, game.turn());
  }, [game]);

  const algorithmFor = useCallback(
    (side: SideId) => (side === "you" ? youAlgorithm : opponentAlgorithm),
    [youAlgorithm, opponentAlgorithm],
  );

  const search = useCallback(
    (fen: string, side: SideId) =>
      suggestMove(fen, {
        depth,
        timeMs: 400 + depth * 450,
        useBook: true,
        algorithm: algorithmFor(side),
      }),
    [algorithmFor, depth],
  );

  const autoPlayEnabledFor = useCallback((side: SideId) => {
    return side === "you" ? youAutoRef.current : opponentAutoRef.current;
  }, []);

  const playOneAutoMove = useCallback(
    async (fen: string, side: SideId) => {
      if (busyRef.current) return;
      if (!autoPlayEnabledFor(side)) return;

      const board = cloneChess(fen);
      if (board.isGameOver()) return;
      if (board.turn() !== turnForSide(side)) return;

      busyRef.current = true;
      setEngineThinking(true);
      setStatus(
        `Auto play (${sideLabel(side)}, ${ALGORITHM_LABEL[algorithmFor(side)]}) — Chesster is thinking…`,
      );
      await new Promise((r) => setTimeout(r, 0));

      try {
        // Re-check: user may have disabled while we yielded.
        if (!autoPlayEnabledFor(side)) {
          setStatus(`Auto play off for ${sideLabel(side)}.`);
          return;
        }

        const data = search(fen, side);
        setResult(data);
        if (!data.move) {
          setHintMove(null);
          setStatus(data.terminal ? `Terminal: ${data.terminal}` : "No move");
          return;
        }

        const { board: next, move } = applyUci(fen, data.move);
        if (!move) {
          setStatus("Engine move was illegal.");
          return;
        }

        const nextFen = next.fen();
        setGameFen(nextFen);
        setFenInput(nextFen);
        const info = lastInfoFromMove(next, move);
        setLastMove(info);
        setSelected(null);
        setHintMove({
          from: data.move.slice(0, 2) as Square,
          to: data.move.slice(2, 4) as Square,
        });

        if (next.isCheckmate()) {
          setStatus(
            side === "you"
              ? `Checkmate — you (Chesster) win. ${describeMoveEvent(info)}`
              : `Checkmate — Chesster wins for the opponent. ${describeMoveEvent(info)}`,
          );
          return;
        }
        if (next.isDraw()) {
          setStatus(`Draw. ${describeMoveEvent(info)}`);
          return;
        }

        setStatus(
          `Auto play (${sideLabel(side)}, ${ALGORITHM_LABEL[data.algorithm]}): ${describeMoveEvent(info)}. Stays on until you turn it off.`,
        );
      } catch (err) {
        setResult(null);
        setHintMove(null);
        setStatus(err instanceof Error ? err.message : "Engine error");
      } finally {
        busyRef.current = false;
        setEngineThinking(false);
      }
    },
    [algorithmFor, autoPlayEnabledFor, search],
  );

  // Keep playing for whichever side has Auto play on, for the whole game.
  useEffect(() => {
    if (busyRef.current) return;
    let board: Chess;
    try {
      board = cloneChess(gameFen);
    } catch {
      return;
    }
    if (board.isGameOver()) return;

    const side: SideId = board.turn() === "w" ? "you" : "opponent";
    if (!autoPlayEnabledFor(side)) return;

    const delayMs = Math.round(
      Math.min(10, Math.max(0.2, autoPlayDelaySec)) * 1000,
    );
    const t = window.setTimeout(() => {
      void playOneAutoMove(gameFen, side);
    }, delayMs);
    return () => window.clearTimeout(t);
  }, [
    autoPlayDelaySec,
    autoPlayEnabledFor,
    gameFen,
    playOneAutoMove,
    youAutoPlay,
    opponentAutoPlay,
  ]);

  const showBestForSide = useCallback(
    async (side: SideId) => {
      if (busyRef.current) return;
      const board = cloneChess(gameFen);
      if (board.isGameOver()) {
        setStatus("Game is already over.");
        return;
      }
      if (board.turn() !== turnForSide(side)) {
        setStatus(
          `Not ${sideLabel(side).toLowerCase()}'s turn — cannot show their move yet.`,
        );
        return;
      }

      busyRef.current = true;
      setEngineThinking(true);
      setStatus(
        `Chesster (${ALGORITHM_LABEL[algorithmFor(side)]}) is finding the best move for ${sideLabel(side)}…`,
      );
      await new Promise((r) => setTimeout(r, 0));

      try {
        const data = search(gameFen, side);
        setResult(data);
        if (data.move) {
          setHintMove({
            from: data.move.slice(0, 2) as Square,
            to: data.move.slice(2, 4) as Square,
          });
          setStatus(
            `${sideLabel(side)}: best move ${data.move} (${data.source === "book" ? "book" : ALGORITHM_LABEL[data.algorithm]})`,
          );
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
    },
    [algorithmFor, gameFen, search],
  );

  const onSquareClick = (sq: Square) => {
    if (engineThinking || game.isGameOver()) return;
    const side: SideId = game.turn() === "w" ? "you" : "opponent";
    if (autoPlayEnabledFor(side)) {
      setStatus(
        `Auto play is on for ${sideLabel(side)} — turn it off to move manually.`,
      );
      return;
    }

    const piece = game.get(sq);

    if (selected) {
      if (selected === sq) {
        setSelected(null);
        return;
      }
      if (targets.has(sq)) {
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
        const info = lastInfoFromMove(board, move);
        setLastMove(info);
        setHintMove(null);
        if (board.isCheckmate()) {
          setStatus(`Checkmate — you win. ${describeMoveEvent(info)}`);
          setResult(null);
          return;
        }
        if (board.isDraw()) {
          setStatus(`Draw. ${describeMoveEvent(info)}`);
          return;
        }
        const event = describeMoveEvent(info);
        setStatus(
          opponentAutoPlay
            ? `${event} — opponent Auto play will reply.`
            : event,
        );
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
        setHintMove(null);
        setResult(null);
        setStatus(
          c.isGameOver()
            ? "Loaded a finished position."
            : "Position loaded.",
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
    setHintMove(null);
    setResult(null);
    setStatus("New game — you are White.");
  };

  const yourTurn = !game.isGameOver() && game.turn() === "w";
  const opponentTurn = !game.isGameOver() && game.turn() === "b";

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
            className={[
              styles.board,
              engineThinking ? styles.thinking : "",
              game.isCheckmate() ? styles.boardMate : "",
              game.isCheck() && !game.isCheckmate() ? styles.boardCheck : "",
            ]
              .filter(Boolean)
              .join(" ")}
            role="grid"
            aria-label="Chessboard"
          >
            {RANKS.map((rank) =>
              FILES.map((file, fileIdx) => {
                const sq = `${file}${rank}` as Square;
                const isDark = (fileIdx + rank) % 2 === 0;
                const piece = game.get(sq);
                const isSel = selected === sq;
                const targetKind = targets.get(sq);
                const isLast =
                  lastMove && (lastMove.from === sq || lastMove.to === sq);
                const isLastCaptureTo =
                  lastMove &&
                  lastMove.to === sq &&
                  (lastMove.tags.includes("capture") ||
                    lastMove.tags.includes("enpassant"));
                const isHint =
                  hintMove && (hintMove.from === sq || hintMove.to === sq);
                const isCheckSq = checkedKing === sq;
                const isMateSq = isCheckSq && game.isCheckmate();
                return (
                  <button
                    key={sq}
                    type="button"
                    role="gridcell"
                    className={[
                      styles.square,
                      isDark ? styles.dark : styles.light,
                      isSel ? styles.selected : "",
                      targetKind === "quiet" ? styles.targetQuiet : "",
                      targetKind === "capture" ? styles.targetCapture : "",
                      targetKind === "castle" ? styles.targetCastle : "",
                      targetKind === "ep" ? styles.targetEp : "",
                      isLast ? styles.last : "",
                      isLastCaptureTo ? styles.lastCapture : "",
                      isHint ? styles.hint : "",
                      isMateSq
                        ? styles.inCheckMate
                        : isCheckSq
                          ? styles.inCheck
                          : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => onSquareClick(sq)}
                    aria-label={
                      isMateSq
                        ? `${sq} king checkmated`
                        : isCheckSq
                          ? `${sq} king in check`
                          : targetKind
                            ? `${sq} ${targetKind}`
                            : sq
                    }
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

          {lastMove?.tags.length ? (
            <div className={styles.eventRow} aria-label="Last move events">
              <span className={styles.eventSan}>{lastMove.san}</span>
              {lastMove.tags.map((tag) => (
                <span
                  key={tag}
                  className={[
                    styles.eventChip,
                    tag === "check" || tag === "checkmate"
                      ? styles.eventDanger
                      : "",
                    tag === "capture" || tag === "enpassant"
                      ? styles.eventCapture
                      : "",
                    tag === "castle" ? styles.eventCastle : "",
                    tag === "promotion" ? styles.eventPromo : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {EVENT_TAG_LABEL[tag]}
                </span>
              ))}
            </div>
          ) : game.isCheckmate() || game.isCheck() ? (
            <div className={styles.eventRow} aria-label="Position status">
              <span
                className={`${styles.eventChip} ${styles.eventDanger}`}
              >
                {game.isCheckmate() ? "Checkmate" : "Check"}
              </span>
            </div>
          ) : null}

          <ul className={styles.legend} aria-label="Board legend">
            <li>
              <span className={`${styles.swatch} ${styles.swatchSelect}`} />{" "}
              Selected
            </li>
            <li>
              <span className={`${styles.swatch} ${styles.swatchQuiet}`} /> Quiet
            </li>
            <li>
              <span className={`${styles.swatch} ${styles.swatchCapture}`} />{" "}
              Capture
            </li>
            <li>
              <span className={`${styles.swatch} ${styles.swatchEp}`} /> En
              passant
            </li>
            <li>
              <span className={`${styles.swatch} ${styles.swatchCastle}`} />{" "}
              Castle
            </li>
            <li>
              <span className={`${styles.swatch} ${styles.swatchLast}`} /> Last
              move
            </li>
            <li>
              <span className={`${styles.swatch} ${styles.swatchHint}`} /> Engine
              hint
            </li>
            <li>
              <span className={`${styles.swatch} ${styles.swatchCheck}`} /> Check
            </li>
          </ul>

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
            <label className={styles.label} htmlFor="auto-delay">
              Time between auto-play moves
            </label>
            <input
              id="auto-delay"
              className={styles.depth}
              type="range"
              min={0.2}
              max={5}
              step={0.1}
              value={autoPlayDelaySec}
              onChange={(e) => setAutoPlayDelaySec(Number(e.target.value))}
            />
            <p className={styles.meta}>
              {autoPlayDelaySec.toFixed(1)}s pause before each auto-play move
            </p>
          </div>

          <div className={styles.panelBlock}>
            <h2 className={styles.panelTitle}>You (White)</h2>
            <p className={styles.meta}>
              Auto play stays on for the whole game until you turn it off
            </p>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.btn}
                disabled={engineThinking || !yourTurn || youAutoPlay}
                onClick={() => void showBestForSide("you")}
              >
                Show best move
              </button>
              <button
                type="button"
                className={youAutoPlay ? styles.btnPrimary : styles.btn}
                aria-pressed={youAutoPlay}
                disabled={engineThinking}
                onClick={() => {
                  setYouAutoPlay((on) => {
                    const next = !on;
                    setStatus(
                      next
                        ? "Auto play on for you — Chesster will move every White turn until you turn it off."
                        : "Auto play off for you.",
                    );
                    return next;
                  });
                }}
              >
                {youAutoPlay ? "Auto play on" : "Auto play"}
              </button>
            </div>
            <AlgorithmPicker
              side="you"
              value={youAlgorithm}
              disabled={engineThinking}
              onChange={(next) => {
                setYouAlgorithm(next);
                setStatus(
                  `You (White) now plays with ${ALGORITHM_LABEL[next]}.`,
                );
              }}
            />
          </div>

          <div className={styles.panelBlock}>
            <h2 className={styles.panelTitle}>Opponent (Black)</h2>
            <p className={styles.meta}>
              Auto play stays on for the whole game until you turn it off
            </p>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.btn}
                disabled={engineThinking || !opponentTurn || opponentAutoPlay}
                onClick={() => void showBestForSide("opponent")}
              >
                Show best move
              </button>
              <button
                type="button"
                className={opponentAutoPlay ? styles.btnPrimary : styles.btn}
                aria-pressed={opponentAutoPlay}
                disabled={engineThinking}
                onClick={() => {
                  setOpponentAutoPlay((on) => {
                    const next = !on;
                    setStatus(
                      next
                        ? "Auto play on for opponent — Chesster will move every Black turn until you turn it off."
                        : "Auto play off for opponent.",
                    );
                    return next;
                  });
                }}
              >
                {opponentAutoPlay ? "Auto play on" : "Auto play"}
              </button>
            </div>
            <AlgorithmPicker
              side="opponent"
              value={opponentAlgorithm}
              disabled={engineThinking}
              onChange={(next) => {
                setOpponentAlgorithm(next);
                setStatus(
                  `Opponent (Black) now plays with ${ALGORITHM_LABEL[next]}.`,
                );
              }}
            />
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
                  <dt>Algorithm</dt>
                  <dd>
                    {result.source === "book"
                      ? `${ALGORITHM_LABEL[result.algorithm]} (book hit)`
                      : ALGORITHM_LABEL[result.algorithm]}
                  </dd>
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
