import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

const execFileAsync = promisify(execFile);
const ROOT = process.cwd();
const SCRIPT = path.join(ROOT, "scripts", "suggest_json.py");

export const runtime = "nodejs";
export const maxDuration = 30;

type Body = {
  fen?: string;
  timeMs?: number;
  depth?: number | null;
  useBook?: boolean;
};

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const fen = typeof body.fen === "string" ? body.fen.trim() : "";
  if (!fen) {
    return NextResponse.json({ error: "fen is required" }, { status: 400 });
  }

  const args = [SCRIPT, fen];
  if (body.depth != null && Number.isFinite(body.depth) && body.depth > 0) {
    args.push("--depth", String(Math.floor(body.depth)));
  } else {
    const timeMs =
      body.timeMs != null && Number.isFinite(body.timeMs) && body.timeMs > 0
        ? Math.floor(body.timeMs)
        : 800;
    args.push("--time", String(timeMs));
  }
  if (body.useBook === false) {
    args.push("--no-book");
  }

  try {
    const { stdout } = await execFileAsync("python3", args, {
      cwd: ROOT,
      timeout: 25_000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, PYTHONUNBUFFERED: "1" },
    });
    const data = JSON.parse(stdout.trim());
    if (data.error) {
      return NextResponse.json(data, { status: 400 });
    }
    return NextResponse.json(data);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "engine failed to respond";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
