import { NextResponse } from "next/server";

// Direct server-side Telegram sending is intentionally disabled.
// Messages are handed off to the official Telegram client for user confirmation.
export async function POST() {
  return NextResponse.json(
    { error: "ارسال مستقیم از سرور غیرفعال است؛ پیام را داخل تلگرام بررسی و دستی ارسال کنید." },
    { status: 410 }
  );
}
