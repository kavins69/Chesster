import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import { createInterface } from "node:readline";

type Proc = ChildProcessByStdio<Writable, Readable, null>;

export type UciInfo = { cp: number | null; mate: number | null; depth: number };
export type UciGo = { depth?: number; nodes?: number; movetimeMs?: number };

/** Minimal UCI client for driving an external engine such as Stockfish. */
export class UciClient {
  private proc: Proc;
  private waiters: Array<{ test: (line: string) => boolean; resolve: (l: string) => void }> = [];
  private lastInfo: UciInfo = { cp: null, mate: null, depth: 0 };
  readonly name: string;

  private constructor(proc: Proc, name: string) {
    this.proc = proc;
    this.name = name;
  }

  static async start(path: string, options: Record<string, string | number | boolean> = {}): Promise<UciClient> {
    const proc = spawn(path, [], { stdio: ["pipe", "pipe", "inherit"] });
    const client = new UciClient(proc, path);
    createInterface({ input: proc.stdout }).on("line", (line) => client.onLine(line));
    client.send("uci");
    await client.waitFor((l) => l === "uciok");
    for (const [k, v] of Object.entries(options)) client.send(`setoption name ${k} value ${v}`);
    client.send("isready");
    await client.waitFor((l) => l === "readyok");
    return client;
  }

  private onLine(line: string): void {
    if (line.startsWith("info ") && line.includes(" score ")) {
      const depth = /\bdepth (\d+)/.exec(line);
      const cp = /\bscore cp (-?\d+)/.exec(line);
      const mate = /\bscore mate (-?\d+)/.exec(line);
      this.lastInfo = {
        cp: cp ? Number(cp[1]) : null,
        mate: mate ? Number(mate[1]) : null,
        depth: depth ? Number(depth[1]) : this.lastInfo.depth,
      };
    }
    const i = this.waiters.findIndex((w) => w.test(line));
    if (i >= 0) this.waiters.splice(i, 1)[0]!.resolve(line);
  }

  send(cmd: string): void {
    this.proc.stdin.write(`${cmd}\n`);
  }

  private waitFor(test: (line: string) => boolean): Promise<string> {
    return new Promise((resolve) => this.waiters.push({ test, resolve }));
  }

  async newGame(): Promise<void> {
    this.send("ucinewgame");
    this.send("isready");
    await this.waitFor((l) => l === "readyok");
  }

  /** Score is from the side to move's point of view, as UCI reports it. */
  async bestMove(startFen: string, moves: string[], go: UciGo): Promise<{ move: string | null; info: UciInfo }> {
    this.lastInfo = { cp: null, mate: null, depth: 0 };
    const pos = startFen === "startpos" ? "startpos" : `fen ${startFen}`;
    this.send(`position ${pos}${moves.length ? ` moves ${moves.join(" ")}` : ""}`);
    const parts = ["go"];
    if (go.depth) parts.push("depth", String(go.depth));
    if (go.nodes) parts.push("nodes", String(go.nodes));
    if (go.movetimeMs) parts.push("movetime", String(go.movetimeMs));
    this.send(parts.join(" "));
    const line = await this.waitFor((l) => l.startsWith("bestmove"));
    const mv = line.split(/\s+/)[1];
    return { move: !mv || mv === "(none)" || mv === "0000" ? null : mv, info: this.lastInfo };
  }

  quit(): void {
    this.send("quit");
    this.proc.stdin.end();
  }
}
