"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, type Move, type Square } from "chess.js";
import { applyUciToChess, boardWithHistory } from "@/lib/engine";
import type {
  PublicEngineRequest,
  PublicEngineResponse,
} from "@/lib/publicEngine.worker";
import {
  classifyTargets,
  kingSquare,
  tagsForMove,
  type LastMoveInfo,
} from "@/lib/boardMarks";
import styles from "../app/play.module.css";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const RANKS = [8, 7, 6, 5, 4, 3, 2, 1] as const;
const UNICODE: Record<string, string> = {
  wK: "♚",
  wQ: "♛",
  wR: "♜",
  wB: "♝",
  wN: "♞",
  wP: "♟",
  bK: "♚",
  bQ: "♛",
  bR: "♜",
  bB: "♝",
  bN: "♞",
  bP: "♟",
};
const START_COUNT: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const CAPTURE_ORDER = ["q", "r", "b", "n", "p"] as const;
const PROMO_CHOICES = ["q", "r", "b", "n"] as const;

type PromoPiece = (typeof PROMO_CHOICES)[number];

function moveToUci(move: Move): string {
  return `${move.from}${move.to}${move.promotion ?? ""}`;
}

function drawReason(board: Chess): string {
  if (board.isThreefoldRepetition()) return "Draw by repetition.";
  if (board.isDrawByFiftyMoves()) return "Draw by the fifty-move rule.";
  if (board.isStalemate()) return "Draw by stalemate.";
  if (board.isInsufficientMaterial()) return "Draw — not enough pieces left to mate.";
  return "The game is a draw.";
}

function pieceCounts(board: Chess, color: "w" | "b"): Record<string, number> {
  const counts: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  for (const row of board.board()) {
    for (const piece of row) {
      if (piece && piece.color === color) counts[piece.type] += 1;
    }
  }
  return counts;
}

function capturedBy(board: Chess, capturer: "w" | "b"): string[] {
  const victim = capturer === "w" ? "b" : "w";
  const left = pieceCounts(board, victim);
  const taken: string[] = [];
  for (const type of CAPTURE_ORDER) {
    const missing = Math.max(0, START_COUNT[type] - left[type]);
    for (let i = 0; i < missing; i++) {
      taken.push(`${victim}${type.toUpperCase()}`);
    }
  }
  return taken;
}

function materialLead(board: Chess, color: "w" | "b"): number {
  const mine = pieceCounts(board, color);
  const theirs = pieceCounts(board, color === "w" ? "b" : "w");
  let lead = 0;
  for (const type of CAPTURE_ORDER) {
    lead += (mine[type] - theirs[type]) * PIECE_VALUE[type];
  }
  return lead;
}

function lastInfoFromMove(after: Chess, move: Move): LastMoveInfo {
  return {
    from: move.from,
    to: move.to,
    san: move.san,
    tags: tagsForMove(after, move),
  };
}

function needsPromotion(board: Chess, from: Square, to: Square): boolean {
  const piece = board.get(from);
  if (!piece || piece.type !== "p") return false;
  return to[1] === "8" || to[1] === "1";
}

export default function PublicPlay() {
  const [historyUci, setHistoryUci] = useState<string[]>([]);
  const [selected, setSelected] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: Square; to: Square } | null>(
    null,
  );
  const [thinking, setThinking] = useState(false);
  const [resigned, setResigned] = useState(false);
  const [engineError, setEngineError] = useState(false);
  const moveListRef = useRef<HTMLOListElement | null>(null);
  const busyRef = useRef(false);
  const genRef = useRef(0);
  const historyRef = useRef(historyUci);
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const dragRef = useRef<{
    from: Square;
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const ignoreClickRef = useRef(false);
  const [dragGhost, setDragGhost] = useState<{
    piece: string;
    x: number;
    y: number;
  } | null>(null);
  const [draggingFrom, setDraggingFrom] = useState<Square | null>(null);
  const [dropSquare, setDropSquare] = useState<Square | null>(null);
  historyRef.current = historyUci;

  useEffect(() => {
    const worker = new Worker(
      new URL("../lib/publicEngine.worker.ts", import.meta.url),
    );
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const game = useMemo(() => boardWithHistory(START_FEN, historyUci), [historyUci]);

  const replay = useMemo(() => {
    const board = new Chess(START_FEN);
    const sans: string[] = [];
    let last: LastMoveInfo | null = null;
    for (const uci of historyUci) {
      const move = applyUciToChess(board, uci);
      if (!move) break;
      sans.push(move.san);
      last = lastInfoFromMove(board, move);
    }
    return { sans, last };
  }, [historyUci]);

  const targets = useMemo(() => classifyTargets(game, selected), [game, selected]);
  const checkedKing = useMemo(() => {
    if (!game.isCheck()) return null;
    return kingSquare(game, game.turn());
  }, [game]);

  const over = resigned || game.isGameOver();
  const yourTurn = !over && game.turn() === "w" && !thinking;

  const status = useMemo(() => {
    if (resigned) return "You resigned. Chesster wins.";
    if (game.isCheckmate()) {
      return game.turn() === "w" ? "Checkmate. Chesster wins." : "Checkmate. You win.";
    }
    if (game.isDraw()) return drawReason(game);
    if (engineError) return "Chesster could not move. Start a new game.";
    if (thinking || game.turn() === "b") return "Chesster is thinking…";
    if (game.isCheck()) return "You are in check. Your move.";
    if (historyUci.length === 0) return "Your move. You are playing White.";
    return replay.last
      ? `Chesster played ${replay.last.san}. Your move.`
      : "Your move.";
  }, [engineError, game, historyUci.length, replay.last, resigned, thinking]);

  const commitPlayerMove = useCallback(
    (from: Square, to: Square, promotion?: PromoPiece) => {
      const board = boardWithHistory(START_FEN, historyRef.current);
      let move: Move | null = null;
      try {
        move = board.move({ from, to, promotion });
      } catch {
        move = null;
      }
      if (!move) return;
      setHistoryUci((prev) => [...prev, moveToUci(move)]);
      setSelected(null);
      setPendingPromo(null);
      setEngineError(false);
    },
    [],
  );

  const reply = useCallback(async () => {
    if (busyRef.current) return;
    const snapshot = historyRef.current;
    let board: Chess;
    try {
      board = boardWithHistory(START_FEN, snapshot);
    } catch {
      return;
    }
    if (board.isGameOver() || board.turn() !== "b") return;

    const gen = genRef.current;
    busyRef.current = true;
    setThinking(true);
    await new Promise((r) => setTimeout(r, 0));
    if (gen !== genRef.current) {
      busyRef.current = false;
      setThinking(false);
      return;
    }

    try {
      const worker = workerRef.current;
      if (!worker) {
        setEngineError(true);
        return;
      }
      const id = ++requestIdRef.current;
      const data = await new Promise<PublicEngineResponse>((resolve, reject) => {
        const onMessage = (event: MessageEvent<PublicEngineResponse>) => {
          if (event.data.id !== id) return;
          worker.removeEventListener("message", onMessage);
          worker.removeEventListener("error", onError);
          resolve(event.data);
        };
        const onError = () => {
          worker.removeEventListener("message", onMessage);
          worker.removeEventListener("error", onError);
          reject(new Error("engine worker failed"));
        };
        worker.addEventListener("message", onMessage);
        worker.addEventListener("error", onError);
        const request: PublicEngineRequest = { id, historyUci: snapshot };
        worker.postMessage(request);
      });
      if (gen !== genRef.current) return;
      if (!data.move) {
        setEngineError(true);
        return;
      }
      const next = boardWithHistory(START_FEN, snapshot);
      const move = applyUciToChess(next, data.move);
      if (!move) {
        setEngineError(true);
        return;
      }
      setHistoryUci((prev) =>
        prev.length === snapshot.length && prev.every((m, i) => m === snapshot[i])
          ? [...prev, data.move as string]
          : prev,
      );
    } catch {
      if (gen === genRef.current) setEngineError(true);
    } finally {
      if (gen === genRef.current) {
        busyRef.current = false;
        setThinking(false);
      }
    }
  }, []);

  useEffect(() => {
    if (resigned || game.isGameOver() || game.turn() !== "b") return;
    const t = window.setTimeout(() => {
      void reply();
    }, 320);
    return () => window.clearTimeout(t);
  }, [game, historyUci, reply, resigned]);

  const clearDrag = () => {
    dragRef.current = null;
    setDragGhost(null);
    setDraggingFrom(null);
    setDropSquare(null);
  };

  const squareFromPoint = (x: number, y: number): Square | null => {
    const node = document.elementFromPoint(x, y);
    const cell = node instanceof Element ? node.closest("[data-square]") : null;
    const sq = cell?.getAttribute("data-square");
    return sq ? (sq as Square) : null;
  };

  const tryDragMove = (from: Square, to: Square) => {
    if (from === to) {
      setSelected(from);
      return;
    }
    const board = boardWithHistory(START_FEN, historyRef.current);
    const legal = board
      .moves({ square: from, verbose: true })
      .some((move) => move.to === to);
    if (legal) {
      if (needsPromotion(board, from, to)) {
        setSelected(from);
        setPendingPromo({ from, to });
        return;
      }
      commitPlayerMove(from, to);
      return;
    }
    const piece = board.get(to);
    if (piece && piece.color === "w" && board.turn() === "w") setSelected(to);
    else setSelected(null);
  };

  const onSquarePointerDown = (
    sq: Square,
    event: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (!yourTurn || pendingPromo || event.button !== 0) return;
    const piece = game.get(sq);
    if (!piece || piece.color !== "w") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      from: sq,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  };

  const onBoardPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    const piece = game.get(drag.from);
    if (!piece) return;
    setSelected(drag.from);
    setDraggingFrom(drag.from);
    setDragGhost({
      piece: UNICODE[`w${piece.type.toUpperCase()}`],
      x: event.clientX,
      y: event.clientY,
    });
    setDropSquare(squareFromPoint(event.clientX, event.clientY));
  };

  const onBoardPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const moved = drag.moved;
    const from = drag.from;
    clearDrag();
    if (!moved) return;
    ignoreClickRef.current = true;
    window.setTimeout(() => {
      ignoreClickRef.current = false;
    }, 0);
    const to = squareFromPoint(event.clientX, event.clientY);
    if (!to) {
      setSelected(from);
      return;
    }
    tryDragMove(from, to);
  };

  const onSquareClick = (sq: Square) => {
    if (ignoreClickRef.current) {
      ignoreClickRef.current = false;
      return;
    }
    if (!yourTurn || pendingPromo) return;
    const piece = game.get(sq);

    if (selected) {
      if (selected === sq) {
        setSelected(null);
        return;
      }
      if (targets.has(sq)) {
        if (needsPromotion(game, selected, sq)) {
          setPendingPromo({ from: selected, to: sq });
          return;
        }
        commitPlayerMove(selected, sq);
        return;
      }
    }

    if (piece && piece.color === "w" && game.turn() === "w") {
      setSelected(sq);
    } else {
      setSelected(null);
    }
  };

  const reset = () => {
    genRef.current += 1;
    busyRef.current = false;
    setThinking(false);
    setHistoryUci([]);
    setSelected(null);
    setPendingPromo(null);
    setResigned(false);
    setEngineError(false);
    clearDrag();
  };

  const undo = () => {
    if (thinking || historyUci.length === 0 || resigned) return;
    setHistoryUci((prev) => {
      if (prev.length === 0) return prev;
      // Drop Chesster's reply and your last move so it is your turn again.
      const drop = prev.length >= 2 ? 2 : 1;
      return prev.slice(0, prev.length - drop);
    });
    setSelected(null);
    setPendingPromo(null);
    setEngineError(false);
    clearDrag();
  };

  const resign = () => {
    if (over || historyUci.length === 0) return;
    genRef.current += 1;
    busyRef.current = false;
    setThinking(false);
    setSelected(null);
    setPendingPromo(null);
    setResigned(true);
  };

  useEffect(() => {
    const list = moveListRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [replay.sans.length]);

  const whiteTaken = capturedBy(game, "w");
  const blackTaken = capturedBy(game, "b");
  const whiteLead = materialLead(game, "w");

  const pairs: { n: number; white: string; black: string }[] = [];
  for (let i = 0; i < replay.sans.length; i += 2) {
    pairs.push({
      n: i / 2 + 1,
      white: replay.sans[i],
      black: replay.sans[i + 1] ?? "",
    });
  }

  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";

  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <div>
          <p className={styles.kicker}>Play chess</p>
          <h1 className={styles.brand}>Chesster</h1>
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.btn} onClick={undo} disabled={thinking || historyUci.length === 0 || resigned}>
            Undo
          </button>
          <button type="button" className={styles.btn} onClick={resign} disabled={over || historyUci.length === 0}>
            Resign
          </button>
          <button type="button" className={styles.btnPrimary} onClick={reset}>
            New game
          </button>
        </div>
      </header>

      <section className={styles.stage} aria-label="Chess game">
        <div className={styles.table}>
          <div className={[styles.seat, thinking ? styles.seatActive : ""].filter(Boolean).join(" ")}>
            <div>
              <p className={styles.seatName}>Chesster</p>
              <p className={styles.seatRole}>Black</p>
            </div>
            <div className={styles.taken} aria-label="Pieces Chesster has captured">
              {blackTaken.map((key, i) => (
                <span key={`${key}-${i}`} className={styles.takenLight}>
                  {UNICODE[key]}
                </span>
              ))}
              {whiteLead < 0 ? <span className={styles.lead}>+{-whiteLead}</span> : null}
            </div>
          </div>

          <div className={styles.boardWrap}>
            <div
              className={[
                styles.board,
                thinking ? styles.thinking : "",
                game.isCheckmate() && !resigned ? styles.boardMate : "",
                game.isCheck() && !game.isCheckmate() && !resigned ? styles.boardCheck : "",
              ]
                .filter(Boolean)
                .join(" ")}
              role="grid"
              aria-label="Chessboard"
              onPointerMove={onBoardPointerMove}
              onPointerUp={onBoardPointerUp}
              onPointerCancel={() => {
                const from = dragRef.current?.from ?? null;
                clearDrag();
                if (from) setSelected(from);
              }}
            >
              {RANKS.map((rank) =>
                FILES.map((file, fileIdx) => {
                  const sq = `${file}${rank}` as Square;
                  const isDark = (fileIdx + rank) % 2 === 1;
                  const piece = game.get(sq);
                  const isSel = selected === sq;
                  const targetKind = targets.get(sq);
                  const last = replay.last;
                  const isLast = last && (last.from === sq || last.to === sq);
                  const isLastCaptureTo =
                    last &&
                    last.to === sq &&
                    (last.tags.includes("capture") || last.tags.includes("enpassant"));
                  const isCheckSq = !resigned && checkedKing === sq;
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
                        isMateSq ? styles.inCheckMate : isCheckSq ? styles.inCheck : "",
                        dropSquare === sq && draggingFrom && targets.has(sq)
                          ? styles.dropTarget
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      data-square={sq}
                      onPointerDown={(event) => onSquarePointerDown(sq, event)}
                      onClick={() => onSquareClick(sq)}
                      aria-label={sq}
                    >
                      {piece ? (
                        <span
                          className={[
                            piece.color === "w" ? styles.whitePiece : styles.blackPiece,
                            draggingFrom === sq ? styles.draggingPiece : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {UNICODE[`${piece.color}${piece.type.toUpperCase()}`]}
                        </span>
                      ) : null}
                      {fileIdx === 0 ? <span className={styles.coordRank}>{rank}</span> : null}
                      {rank === 1 ? <span className={styles.coordFile}>{file}</span> : null}
                    </button>
                  );
                }),
              )}
            </div>

            {pendingPromo ? (
              <div className={styles.promo} role="dialog" aria-label="Choose a promotion piece">
                <p className={styles.promoTitle}>Promote to</p>
                <div className={styles.promoRow}>
                  {PROMO_CHOICES.map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      className={styles.promoBtn}
                      onClick={() => commitPlayerMove(pendingPromo.from, pendingPromo.to, choice)}
                    >
                      {UNICODE[`w${choice.toUpperCase()}`]}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className={styles.promoCancel}
                  onClick={() => setPendingPromo(null)}
                >
                  Cancel
                </button>
              </div>
            ) : null}
            {dragGhost ? (
              <span
                className={`${styles.whitePiece} ${styles.dragGhost}`}
                style={{ left: dragGhost.x, top: dragGhost.y }}
                aria-hidden="true"
              >
                {dragGhost.piece}
              </span>
            ) : null}
          </div>

          <div className={[styles.seat, yourTurn ? styles.seatActive : ""].filter(Boolean).join(" ")}>
            <div>
              <p className={styles.seatName}>You</p>
              <p className={styles.seatRole}>White</p>
            </div>
            <div className={styles.taken} aria-label="Pieces you have captured">
              {whiteTaken.map((key, i) => (
                <span key={`${key}-${i}`} className={styles.takenDark}>
                  {UNICODE[key]}
                </span>
              ))}
              {whiteLead > 0 ? <span className={styles.lead}>+{whiteLead}</span> : null}
            </div>
          </div>
        </div>

        <aside className={styles.side} aria-label="Game information">
          <p className={styles.status} aria-live="polite">
            {status}
          </p>
          {over ? (
            <button type="button" className={styles.btnPrimary} onClick={reset}>
              Play again
            </button>
          ) : null}

          <div className={styles.moves}>
            <h2 className={styles.sideTitle}>Moves</h2>
            {pairs.length === 0 ? (
              <p className={styles.empty}>The game starts when you move a piece.</p>
            ) : (
              <ol className={styles.moveList} ref={moveListRef}>
                {pairs.map((pair) => (
                  <li key={pair.n}>
                    <span className={styles.moveNum}>{pair.n}.</span>
                    <span>{pair.white}</span>
                    <span>{pair.black}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <p className={styles.hint}>
            Drag a piece to its square, or tap the piece and then the square.
          </p>
        </aside>
      </section>

      <footer className={styles.foot}>
        <a href={`${base}/admin/`}>Staff</a>
      </footer>
    </main>
  );
}
