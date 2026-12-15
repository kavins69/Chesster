import { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_TIME_MS,
  MAX_DEPTH,
  MAX_TIME_MS,
  suggestMove,
} from "@/lib/engine";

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

  let depth: number | null = null;
  if (body.depth != null && Number.isFinite(body.depth)) {
    depth = Math.min(Math.max(1, Math.floor(body.depth)), MAX_DEPTH);
  }

  let timeMs = DEFAULT_TIME_MS;
  if (body.timeMs != null && Number.isFinite(body.timeMs)) {
    timeMs = Math.min(Math.max(1, Math.floor(body.timeMs)), MAX_TIME_MS);
  } else if (depth != null) {
    // Depth requests still get a hard wall-clock budget so serverless never hangs.
    timeMs = Math.min(400 + depth * 500, MAX_TIME_MS);
  }

  try {
    const data = suggestMove(fen, {
      depth,
      timeMs,
      useBook: body.useBook !== false,
    });
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "engine failed";
    const status = message.toLowerCase().includes("fen") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
