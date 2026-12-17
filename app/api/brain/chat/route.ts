import { NextRequest, NextResponse } from "next/server";
import { BRAIN_SYSTEM_PROMPT, normalizeBrainMessages } from "@/lib/brain/core";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

  if (!apiToken || !accountId) {
    return NextResponse.json(
      { error: "اتصال Cloudflare کامل نیست؛ API Token و Account ID باید در تنظیمات سرور ثبت شوند." },
      { status: 503 }
    );
  }

  const body = await request.json().catch(() => null);
  const messages = normalizeBrainMessages(body?.messages);
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "پیام معتبر ارسال نشده است." }, { status: 400 });
  }

  const model = process.env.CLOUDFLARE_MODEL || "@cf/meta/llama-3.2-1b-instruct";
  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: BRAIN_SYSTEM_PROMPT }, ...messages],
          chat_template_kwargs: { enable_thinking: false },
          temperature: 0.6,
          max_completion_tokens: 700,
        }),
        signal: AbortSignal.timeout(25000),
      }
    );

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const providerMessage =
        data?.errors?.[0]?.message ||
        data?.error?.message ||
        "Cloudflare Workers AI پاسخ نداد.";
      return NextResponse.json(
        { error: providerMessage },
        { status: response.status === 429 ? 429 : 502 }
      );
    }

    const answer = data?.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) {
      return NextResponse.json(
        { error: data?.errors?.[0]?.message || "مدل پاسخ متنی برنگرداند؛ دوباره تلاش کن." },
        { status: 502 }
      );
    }

    return NextResponse.json({ answer, model: data?.model || model });
  } catch {
    return NextResponse.json(
      { error: "ارتباط با موتور هوش مصنوعی Cloudflare برقرار نشد." },
      { status: 502 }
    );
  }
}
