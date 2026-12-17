import { NextRequest, NextResponse } from "next/server";
import { BRAIN_SYSTEM_PROMPT, normalizeBrainMessages } from "@/lib/brain/core";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "برای فعال‌کردن مغز هوشمند، اتصال ارائه‌دهنده مدل لازم است." },
      { status: 503 }
    );
  }

  const body = await request.json().catch(() => null);
  const messages = normalizeBrainMessages(body?.messages);
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "پیام معتبر ارسال نشده است." }, { status: 400 });
  }

  const model = process.env.OPENROUTER_MODEL || "openrouter/free";
  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.APP_URL || "https://kingfazl-app.vercel.app",
        "X-Title": "KingFazl Brain"
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: BRAIN_SYSTEM_PROMPT }, ...messages],
        temperature: 0.6,
        max_tokens: 1200
      }),
      signal: AbortSignal.timeout(25000)
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      return NextResponse.json(
        { error: data?.error?.message || "ارائه‌دهنده هوش مصنوعی پاسخ نداد." },
        { status: response.status === 429 ? 429 : 502 }
      );
    }
    const answer = data?.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) {
      return NextResponse.json({ error: "پاسخ معتبری از مدل دریافت نشد." }, { status: 502 });
    }
    return NextResponse.json({ answer, model: data?.model || model });
  } catch {
    return NextResponse.json({ error: "ارتباط با موتور هوش مصنوعی برقرار نشد." }, { status: 502 });
  }
}
