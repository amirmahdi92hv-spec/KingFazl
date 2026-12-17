import { NextRequest, NextResponse } from "next/server";
import { Redis } from "@upstash/redis";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return NextResponse.json({ error: "صف اعلان‌ها تنظیم نشده است." }, { status: 503 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 400 }); }
  const input = body as { message?: unknown; type?: unknown };
  if (typeof input.message !== "string" || !input.message.trim() || input.message.length > 2000) {
    return NextResponse.json({ error: "متن اعلان باید بین ۱ تا ۲۰۰۰ کاراکتر باشد." }, { status: 400 });
  }

  try {
    const redis = new Redis({ url, token });
    const item = { id: crypto.randomUUID(), message: input.message.trim(), type: typeof input.type === "string" ? input.type.slice(0, 40) : "admin", createdAt: new Date().toISOString() };
    await redis.lpush("kingfazl:notifications", JSON.stringify(item));
    return NextResponse.json({ ok: true, id: item.id });
  } catch {
    return NextResponse.json({ error: "ثبت اعلان در صف ناموفق بود." }, { status: 502 });
  }
}
