import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

function originAllowed(request: NextRequest) {
  return request.headers.get("origin") === request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) {
    return NextResponse.json({ error: "درخواست از مبدأ نامعتبر پذیرفته نمی‌شود." }, { status: 403 });
  }

  try {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const allowed = (process.env.TELEGRAM_BUSINESS_CONNECTION_IDS ?? "").split(",").map(x => x.trim()).filter(Boolean);
    if (!token) return NextResponse.json({ error: "توکن ربات هنوز در تنظیمات سرور ثبت نشده است." }, { status: 503 });

    const form = await request.formData();
    const chatId = String(form.get("chatId") ?? "").trim();
    const connectionId = String(form.get("businessConnectionId") ?? "").trim();
    const caption = String(form.get("caption") ?? "").trim();
    const file = form.get("file");

    if (!/^-?\d+$/.test(chatId)) return NextResponse.json({ error: "شناسه عددی گفت‌وگو نامعتبر است." }, { status: 400 });
    if (!allowed.includes(connectionId)) return NextResponse.json({ error: "این اتصال کاری مجاز نیست." }, { status: 403 });
    if (!(file instanceof File)) return NextResponse.json({ error: "فایلی انتخاب نشده است." }, { status: 400 });
    if (file.size < 1 || file.size > 20 * 1024 * 1024) return NextResponse.json({ error: "حجم فایل باید حداکثر ۲۰ مگابایت باشد." }, { status: 413 });
    if (caption.length > 1024) return NextResponse.json({ error: "توضیح فایل حداکثر ۱۰۲۴ نویسه است." }, { status: 400 });

    const type = file.type.toLowerCase();
    let method = "sendDocument";
    if (type.startsWith("image/")) method = "sendPhoto";
    else if (type.startsWith("video/")) method = "sendVideo";
    else if (type === "audio/ogg" || type === "audio/opus") method = "sendVoice";

    const payload = new FormData();
    payload.set("business_connection_id", connectionId);
    payload.set("chat_id", chatId);
    payload.set(method === "sendPhoto" ? "photo" : method === "sendVideo" ? "video" : method === "sendVoice" ? "voice" : "document", file, file.name);
    if (caption) payload.set("caption", caption);

    const upstream = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", body: payload, cache: "no-store" });
    const result = await upstream.json();
    if (!upstream.ok || !result.ok) {
      return NextResponse.json({ error: result.description || "تلگرام فایل را نپذیرفت." }, { status: upstream.status || 502 });
    }
    return NextResponse.json({ ok: true, messageId: result.result?.message_id });
  } catch {
    return NextResponse.json({ error: "در پردازش فایل خطایی رخ داد." }, { status: 500 });
  }
}