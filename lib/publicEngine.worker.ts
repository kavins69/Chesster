import { MAX_DEPTH, MAX_TIME_MS, suggestMove } from "./engine";

export type PublicEngineRequest = {
  id: number;
  historyUci: string[];
};

export type PublicEngineResponse = {
  id: number;
  move: string | null;
};

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

self.onmessage = (event: MessageEvent<PublicEngineRequest>) => {
  const { id, historyUci } = event.data;
  try {
    const result = suggestMove(START_FEN, {
      depth: MAX_DEPTH,
      timeMs: MAX_TIME_MS,
      useBook: true,
      algorithm: "alphabeta",
      historyUci,
    });
    const response: PublicEngineResponse = { id, move: result.move };
    self.postMessage(response);
  } catch {
    const response: PublicEngineResponse = { id, move: null };
    self.postMessage(response);
  }
};
