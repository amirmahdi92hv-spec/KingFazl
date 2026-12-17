import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const setupSecret = process.env.TELEGRAM_SETUP_SECRET;
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!token || !setupSecret || !webhookSecret) {
    return NextResponse.json({ ok: false, error: "تنظیمات ربات در Vercel کامل نیست." }, { status: 503 });
  }

  if (request.nextUrl.searchParams.get("key") !== setupSecret) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const webhookUrl = new URL("/api/telegram/webhook", request.url).toString();
  const result = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: webhookSecret,
      allowed_updates: ["message"]
    })
  });
  const data = await result.json().catch(() => null);
  return NextResponse.json({ ok: result.ok && data?.ok === true, description: data?.description ?? "Telegram API response" }, { status: result.ok && data?.ok === true ? 200 : 502 });
}
