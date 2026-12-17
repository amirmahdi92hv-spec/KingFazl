import { NextRequest, NextResponse } from "next/server";
export const runtime = "nodejs";
// This route is protected by the dashboard's normal admin session middleware.
export async function GET(request: NextRequest) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!token || !webhookSecret) return NextResponse.json({ ok: false, error: "توکن ربات یا کلید وب‌هوک در Vercel تنظیم نشده است." }, { status: 503 });
  const webhookUrl = new URL("/api/telegram/webhook", request.url).toString();
  const result = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: webhookUrl, secret_token: webhookSecret, allowed_updates: ["message"] })
  });
  const data = await result.json().catch(() => null);
  return NextResponse.json({ ok: result.ok && data?.ok === true, description: data?.description ?? "Telegram API response" }, { status: result.ok && data?.ok === true ? 200 : 502 });
}