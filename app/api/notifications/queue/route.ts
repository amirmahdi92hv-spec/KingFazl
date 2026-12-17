import { NextRequest, NextResponse } from "next/server";
import { Redis } from "@upstash/redis";

export const runtime = "nodejs";
const redis = Redis.fromEnv();
const QUEUE_KEY = "kingfazl:admin-notifications";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 3500) {
    return NextResponse.json({ ok: false, error: "متن اعلان نامعتبر است." }, { status: 400 });
  }
  const item = { id: crypto.randomUUID(), message, createdAt: new Date().toISOString() };
  await redis.rpush(QUEUE_KEY, JSON.stringify(item));
  return NextResponse.json({ ok: true, id: item.id });
}
