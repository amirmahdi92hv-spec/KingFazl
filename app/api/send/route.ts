import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

type SendBody = {
  chatId?: string;
  text?: string;
  businessConnectionId?: string;
};

function originAllowed(request: NextRequest) {
  return request.headers.get("origin") === request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) {
    return NextResponse.json({ error: "درخواست از مبدأ نامعتبر پذیرفته نمی‌شود." }, { status: 403 });
  }

  try {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const allowedConnections = (process.env.TELEGRAM_BUSINESS_CONNECTION_IDS ?? "")
      .split(",").map((value) => value.trim()).filter(Boolean);

    if (!token) {
      return NextResponse.json({ error: "توکن ربات هنوز در تنظیمات سرور ثبت نشده است." }, { status: 503 });
    }

    const body = (await request.json()) as SendBody;
    const chatId = body.chatId?.trim();
    const text = body.text?.trim();
    const connectionId = body.businessConnectionId?.trim();

    if (!chatId || !/^-?\d+$/.test(chatId)) {
      return NextResponse.json({ error: "شناسه عددی گفت‌وگو را وارد کنید." }, { status: 400 });
    }
    if (!text || text.length > 4096) {
      return NextResponse.json({ error: "متن پیام باید بین ۱ تا ۴۰۹۶ نویسه باشد." }, { status: 400 });
    }
    if (!connectionId || !allowedConnections.includes(connectionId)) {
      return NextResponse.json({ error: "این حساب کاری در فهرست اتصال‌های مجاز ثبت نشده است." }, { status: 403 });
    }

    const telegramResponse = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        business_connection_id: connectionId,
        chat_id: chatId,
        text,
        link_preview_options: { is_disabled: true }
      }),
      cache: "no-store",
    });

    const result = await telegramResponse.json();
    if (!telegramResponse.ok || !result.ok) {
      return NextResponse.json({
        error: result.description || "تلگرام ارسال پیام را نپذیرفت.",
        telegramErrorCode: result.error_code ?? null
      }, { status: telegramResponse.status || 502 });
    }

    return NextResponse.json({
      ok: true,
      messageId: result.result?.message_id,
      date: result.result?.date
    });
  } catch {
    return NextResponse.json({ error: "در پردازش درخواست خطایی رخ داد." }, { status: 500 });
  }
}