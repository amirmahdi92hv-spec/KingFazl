/// <reference types="@cloudflare/workers-types" />

interface Env {
  DB: D1Database;
  BOT_TOKEN: string;
  ADMIN_TELEGRAM_ID: string;
  FRONTEND_ORIGIN?: string;
}

type TelegramUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
};

type AuthenticatedUser = {
  id: string;
  telegram_user_id: string;
  telegram_username: string | null;
  display_name: string;
  role: "user" | "admin" | "support";
  status: "active" | "suspended" | "deleted";
};

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });

function corsHeaders(request: Request, env: Env): Headers {
  const headers = new Headers({ "Vary": "Origin" });
  const origin = request.headers.get("Origin");
  if (origin && env.FRONTEND_ORIGIN && origin === env.FRONTEND_ORIGIN) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, X-Telegram-Init-Data");
    headers.set("Access-Control-Max-Age", "86400");
  }
  return headers;
}

async function hmac(key: ArrayBuffer | Uint8Array, value: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key instanceof Uint8Array ? key : new Uint8Array(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(value));
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function verifyTelegramInitData(initData: string, botToken: string): Promise<TelegramUser | null> {
  if (!initData || initData.length > 12_000) return null;
  const params = new URLSearchParams(initData);
  const hashes = params.getAll("hash");
  if (hashes.length !== 1 || !/^[a-f0-9]{64}$/i.test(hashes[0])) return null;

  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(authDate) || authDate > now + 60 || now - authDate > 86_400) return null;

  const entries = Array.from(params.entries())
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const dataCheckString = entries.map(([key, value]) => `${key}=${value}`).join("\n");

  const secretKey = await hmac(new TextEncoder().encode("WebAppData"), botToken);
  const expected = toHex(await hmac(secretKey, dataCheckString));
  const actualBytes = new Uint8Array(expected.length / 2);
  const suppliedBytes = new Uint8Array(hashes[0].length / 2);
  for (let i = 0; i < actualBytes.length; i++) {
    actualBytes[i] = Number.parseInt(expected.slice(i * 2, i * 2 + 2), 16);
    suppliedBytes[i] = Number.parseInt(hashes[0].slice(i * 2, i * 2 + 2), 16);
  }
  if (actualBytes.length !== suppliedBytes.length || !crypto.subtle) return null;
  let diff = 0;
  for (let i = 0; i < actualBytes.length; i++) diff |= actualBytes[i] ^ suppliedBytes[i];
  if (diff !== 0) return null;

  try {
    const rawUser = params.get("user");
    if (!rawUser) return null;
    const user = JSON.parse(rawUser) as TelegramUser;
    if (!Number.isSafeInteger(user.id) || user.id <= 0) return null;
    return user;
  } catch {
    return null;
  }
}

async function authenticate(request: Request, env: Env): Promise<AuthenticatedUser | Response> {
  if (!env.BOT_TOKEN || !env.ADMIN_TELEGRAM_ID) return json({ error: "تنظیمات محرمانه سرویس کامل نیست." }, 503);
  const initData = request.headers.get("X-Telegram-Init-Data");
  if (!initData) return json({ error: "احراز هویت تلگرام ارسال نشده است." }, 401);

  const telegramUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
  if (!telegramUser) return json({ error: "اطلاعات ورود تلگرام نامعتبر یا منقضی شده است." }, 401);

  const telegramId = String(telegramUser.id);
  const userId = `tg_${telegramId}`;
  const displayName = [telegramUser.first_name, telegramUser.last_name].filter(Boolean).join(" ").slice(0, 100);

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO users (id, telegram_user_id, telegram_username, display_name, role)
       VALUES (?, ?, ?, ?, CASE WHEN ? = ? THEN 'admin' ELSE 'user' END)
       ON CONFLICT(telegram_user_id) DO UPDATE SET
         telegram_username = excluded.telegram_username,
         display_name = excluded.display_name,
         role = CASE WHEN excluded.telegram_user_id = ? THEN 'admin' ELSE users.role END,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
    ).bind(userId, telegramId, telegramUser.username ?? null, displayName, telegramId, env.ADMIN_TELEGRAM_ID, env.ADMIN_TELEGRAM_ID),
    env.DB.prepare(
      "INSERT OR IGNORE INTO wallet_accounts (user_id, balance_toman) VALUES (?, 0)",
    ).bind(userId),
  ]);

  const user = await env.DB.prepare(
    "SELECT id, telegram_user_id, telegram_username, display_name, role, status FROM users WHERE telegram_user_id = ?",
  ).bind(telegramId).first<AuthenticatedUser>();

  if (!user || user.status !== "active") return json({ error: "حساب کاربری فعال نیست." }, 403);
  return user;
}

function isResponse(value: AuthenticatedUser | Response): value is Response {
  return value instanceof Response;
}

async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") {
    const headers = corsHeaders(request, env);
    if (request.headers.get("Origin") && !headers.has("Access-Control-Allow-Origin")) {
      return json({ error: "مبدأ درخواست مجاز نیست." }, 403);
    }
    return new Response(null, { status: 204, headers });
  }

  if (request.method === "GET" && url.pathname === "/health") {
    return json({ ok: true, service: "kingfazl-platform-api" });
  }

  if (request.headers.get("Origin") && env.FRONTEND_ORIGIN && request.headers.get("Origin") !== env.FRONTEND_ORIGIN) {
    return json({ error: "مبدأ درخواست مجاز نیست." }, 403);
  }

  if (request.method === "POST" && url.pathname === "/api/auth/telegram") {
    const user = await authenticate(request, env);
    if (isResponse(user)) return user;
    return json({ ok: true, user });
  }

  if (request.method === "GET" && url.pathname === "/api/me") {
    const user = await authenticate(request, env);
    if (isResponse(user)) return user;
    return json({ user });
  }

  if (url.pathname === "/api/projects" && request.method === "GET") {
    const user = await authenticate(request, env);
    if (isResponse(user)) return user;
    const result = await env.DB.prepare(
      "SELECT id, title, project_type, tier, status, preview_url, preview_expires_at, created_at, updated_at FROM projects WHERE user_id = ? AND status <> 'archived' ORDER BY created_at DESC LIMIT 50",
    ).bind(user.id).all();
    return json({ projects: result.results });
  }

  if (url.pathname === "/api/projects" && request.method === "POST") {
    const user = await authenticate(request, env);
    if (isResponse(user)) return user;
    const body = await request.json().catch(() => null) as { title?: unknown; project_type?: unknown; tier?: unknown } | null;
    const title = typeof body?.title === "string" ? body.title.trim().slice(0, 80) : "";
    const allowedTypes = ["website", "store", "telegram_bot", "mini_app", "mobile_app", "ai_agent", "api", "other"];
    const projectType = typeof body?.project_type === "string" && allowedTypes.includes(body.project_type)
      ? body.project_type
      : "";
    const tier = body?.tier === "KF2" || body?.tier === "KF3" ? body.tier : "KF1";
    if (!title || !projectType) return json({ error: "عنوان و نوع پروژه معتبر لازم است." }, 400);

    const count = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM projects WHERE user_id = ? AND status <> 'archived'",
    ).bind(user.id).first<{ total: number }>();
    if ((count?.total ?? 0) >= 3) return json({ error: "سقف سه پروژه فعال پر شده است." }, 409);

    const id = crypto.randomUUID();
    try {
      await env.DB.prepare(
        "INSERT INTO projects (id, user_id, title, project_type, tier, status) VALUES (?, ?, ?, ?, ?, 'draft')",
      ).bind(id, user.id, title, projectType, tier).run();
    } catch (error) {
      if (error instanceof Error && error.message.includes("project_limit_reached")) {
        return json({ error: "سقف سه پروژه فعال پر شده است." }, 409);
      }
      throw error;
    }

    return json({ ok: true, project: { id, title, project_type: projectType, tier, status: "draft" } }, 201);
  }

  return json({ error: "مسیر پیدا نشد." }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const response = await handle(request, env);
      const headers = corsHeaders(request, env);
      const merged = new Headers(response.headers);
      headers.forEach((value, key) => merged.set(key, value));
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers: merged });
    } catch {
      return json({ error: "خطای داخلی سرویس. جزئیات محرمانه ثبت یا نمایش داده نمی‌شود." }, 500, corsHeaders(request, env));
    }
  },
};
