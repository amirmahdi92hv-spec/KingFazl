import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!token || !secret) return NextResponse.json({ ok: false }, { status: 503 });

  if (request.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const update = await request.json().catch(() => null);
  const message = update?.message;
  const text = typeof message?.text === "string" ? message.text.trim() : "";
  const chatId = message?.chat?.id;
  const command = text.split(/\\s+/)[0].split("@")[0];

  if (!chatId || command !== "/start") {
    return NextResponse.json({ ok: true });
  }

  // Use the host that received this webhook so preview deployments never
  // send users to an unrelated or stale production domain.
  const appUrl = new URL("/", request.url).origin;
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: "به KingFazl خوش آمدی. برای بازکردن پنل روی دکمه زیر بزن:",
      reply_markup: {
        inline_keyboard: [[{ text: "ورود به مینی‌اپ KingFazl", web_app: { url: appUrl } }]]
      }
    })
  });

  if (!response.ok) return NextResponse.json({ ok: false }, { status: 502 });
  return NextResponse.json({ ok: true });
}
