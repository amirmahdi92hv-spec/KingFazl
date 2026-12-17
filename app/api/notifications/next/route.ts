import { NextRequest, NextResponse } from "next/server";
import { Redis } from "@upstash/redis";

export const runtime = "nodejs";
const redis = Redis.fromEnv();
const QUEUE_KEY = "kingfazl:admin-notifications";

export async function GET(request: NextRequest) {
  const secret = process.env.BRIDGE_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const raw = await redis.lpop<string>(QUEUE_KEY);
  if (!raw) return NextResponse.json({ ok: true, item: null });
  try {
    return NextResponse.json({ ok: true, item: typeof raw === "string" ? JSON.parse(raw) : raw });
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid queue item" }, { status: 500 });
  }
}
