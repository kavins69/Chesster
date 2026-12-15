import { NextRequest, NextResponse } from "next/server";
import { suggestMove } from "@/lib/engine";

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

  const depth =
    body.depth != null && Number.isFinite(body.depth) && body.depth > 0
      ? Math.floor(body.depth)
      : null;
  const timeMs =
    body.timeMs != null && Number.isFinite(body.timeMs) && body.timeMs > 0
      ? Math.floor(body.timeMs)
      : 800;

  try {
    const data = suggestMove(fen, {
      depth,
      timeMs: depth != null ? null : timeMs,
      useBook: body.useBook !== false,
    });
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "engine failed";
    const status = message.toLowerCase().includes("fen") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
