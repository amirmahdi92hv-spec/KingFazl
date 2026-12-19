/// <reference types="@cloudflare/workers-types" />

interface Env {
  DB: D1Database;
  AI: Ai;
  ASSETS?: R2Bucket;
  BOT_TOKEN: string;
  ADMIN_TELEGRAM_ID: string;
  FRONTEND_ORIGIN?: string;
  WEB_APP_URL?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  OPENAI_API_KEY?: string;
  OPENAI_API_KEY_2?: string;
  OPENAI_API_KEY_3?: string;
  DEEPSEEK_API_KEY?: string;
  DEEPSEEK_API_KEY_2?: string;
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  MISTRAL_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
}

type TelegramUser = { id: number; first_name?: string; last_name?: string; username?: string };
type User = {
  id: string; telegram_user_id: string; telegram_username: string | null;
  display_name: string; role: "user" | "admin" | "support";
  status: "active" | "suspended" | "deleted";
};

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const nowIso = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
const isResponse = (v: User | Response): v is Response => v instanceof Response;
const err = (message: string, status = 400) => json({ error: message }, status);

function corsHeaders(request: Request, env: Env): Headers {
  const h = new Headers({ Vary: "Origin" });
  const origin = request.headers.get("Origin");
  if (origin && env.FRONTEND_ORIGIN && origin === env.FRONTEND_ORIGIN) {
    h.set("Access-Control-Allow-Origin", origin);
    h.set("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
    h.set("Access-Control-Allow-Headers", "Content-Type, X-Telegram-Init-Data");
    h.set("Access-Control-Max-Age", "86400");
  }
  return h;
}
async function hmac(key: ArrayBuffer | Uint8Array, value: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey("raw", key instanceof Uint8Array ? key : new Uint8Array(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, new TextEncoder().encode(value));
}
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, "0")).join("");

async function verifyInitData(initData: string, token: string): Promise<TelegramUser | null> {
  if (!initData || initData.length > 12000) return null;
  const p = new URLSearchParams(initData), hashes = p.getAll("hash");
  if (hashes.length !== 1 || !/^[a-f0-9]{64}$/i.test(hashes[0])) return null;
  const authDate = Number(p.get("auth_date")), now = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(authDate) || authDate > now + 60 || now - authDate > 86400) return null;
  const data = Array.from(p.entries()).filter(([k]) => k !== "hash")
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([k, v]) => k + "=" + v).join("\n");
  const secret = await hmac(new TextEncoder().encode("WebAppData"), token);
  const expected = hex(await hmac(secret, data)).toLowerCase(), supplied = hashes[0].toLowerCase();
  let diff = expected.length ^ supplied.length;
  for (let i = 0; i < Math.min(expected.length, supplied.length); i++) diff |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const raw = p.get("user"); if (!raw) return null;
    const user = JSON.parse(raw) as TelegramUser;
    return Number.isSafeInteger(user.id) && user.id > 0 ? user : null;
  } catch { return null; }
}

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
async function providerChat(env: Env, messages: ChatMessage[], maxTokens: number, temperature: number): Promise<{response:string;model:string}> {
  // Free/low-friction providers are attempted before the optional paid OpenAI API.
  // Backup credentials are only tried after 401/403, never to bypass a 429 quota.
  const providers = [
    {name:"deepseek",base:"https://api.deepseek.com/chat/completions",model:"deepseek-flash",keys:[env.DEEPSEEK_API_KEY,env.DEEPSEEK_API_KEY_2].filter(Boolean) as string[]},
    {name:"gemini",base:"https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",model:"gemini-3.8-flash",keys:[env.GEMINI_API_KEY].filter(Boolean) as string[]},
    {name:"groq",base:"https://api.groq.com/openai/v1/chat/completions",model:"openai/gpt-oss-120b",keys:[env.GROQ_API_KEY].filter(Boolean) as string[]},
    {name:"mistral",base:"https://api.mistral.ai/v1/chat/completions",model:"mistral-small-4-0-26-03",keys:[env.MISTRAL_API_KEY].filter(Boolean) as string[]},
    {name:"openrouter",base:"https://openrouter.ai/api/v1/chat/completions",model:"openrouter/free",keys:[env.OPENROUTER_API_KEY].filter(Boolean) as string[]},
    {name:"openai",base:"https://api.openai.com/v1/chat/completions",model:"gpt-4.1-mini",keys:[env.OPENAI_API_KEY,env.OPENAI_API_KEY_2,env.OPENAI_API_KEY_3].filter(Boolean) as string[]}
  ];
  let lastError = "No AI provider configured";
  for (const p of providers) {
    for (const key of p.keys) {
      let response: Response;
      try {
        response = await fetch(p.base,{method:"POST",headers:{"content-type":"application/json","authorization":"Bearer "+key},body:JSON.stringify({model:p.model,messages,max_tokens:maxTokens,temperature}),signal:AbortSignal.timeout(12000)});
      } catch (e) { lastError=p.name+" network error: "+String(e); break; }
      if (response.status===401 || response.status===403) { lastError=p.name+" credentials rejected"; continue; }
      if (!response.ok) { lastError=p.name+" returned HTTP "+response.status; break; }
      const data=await response.json().catch(()=>null) as any;
      const raw=data?.choices?.[0]?.message?.content;
      const answer=typeof raw==="string"?raw.trim():Array.isArray(raw)?raw.map((part:any)=>typeof part?.text==="string"?part.text:"").join("").trim():"";
      if (answer) return {response:answer,model:p.name+"/"+p.model};
      lastError=p.name+" returned an empty response";
      break;
    }
  }
  if (env.AI) {
    try {
      const result=await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast",{messages,max_tokens:maxTokens,temperature}) as {response?:string};
      if (result?.response?.trim()) return {response:result.response.trim(),model:"cloudflare/llama-3.3-70b"};
    } catch (e) { lastError="cloudflare AI: "+String(e); }
  }
  throw new Error(lastError);
}

async function authenticate(request: Request, env: Env): Promise<User | Response> {
  if (!env.BOT_TOKEN || !env.ADMIN_TELEGRAM_ID) return err("تنظیمات محرمانه سرویس کامل نیست.", 503);
  const initData = request.headers.get("X-Telegram-Init-Data");
  if (!initData) return err("احراز هویت تلگرام ارسال نشده است.", 401);
  const tg = await verifyInitData(initData, env.BOT_TOKEN);
  if (!tg) return err("اطلاعات ورود تلگرام نامعتبر یا منقضی شده است.", 401);
  const tid = String(tg.id), id = "tg_" + tid;
  const adminTelegramId = String(env.ADMIN_TELEGRAM_ID || "").trim();
  const name = [tg.first_name, tg.last_name].filter(Boolean).join(" ").slice(0, 100) || "کاربر";
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users (id,telegram_user_id,telegram_username,display_name,role) VALUES (?,?,?,?,CASE WHEN ?=? THEN 'admin' ELSE 'user' END) ON CONFLICT(telegram_user_id) DO UPDATE SET telegram_username=excluded.telegram_username,display_name=excluded.display_name,role=CASE WHEN excluded.telegram_user_id=? THEN 'admin' ELSE users.role END,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')")
      .bind(id, tid, tg.username ?? null, name, tid, adminTelegramId, adminTelegramId),
    env.DB.prepare("INSERT OR IGNORE INTO wallet_accounts(user_id,balance_toman) VALUES (?,0)").bind(id),
    env.DB.prepare("INSERT OR IGNORE INTO user_limits(user_id) VALUES (?)").bind(id),
  ]);
  const user = await env.DB.prepare("SELECT id,telegram_user_id,telegram_username,display_name,role,status FROM users WHERE telegram_user_id=?").bind(tid).first<User>();
  if (!user || user.status !== "active") return err("حساب کاربری فعال نیست.", 403);
  return user;
}
async function admin(user: User) { return user.role === "admin"; }
async function audit(env: Env, actor: string, action: string, type: string, entity: string | null, meta: unknown = {}) {
  await env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,metadata_json) VALUES (?,?,?,?,?,?)")
    .bind(uuid(), actor, action, type, entity, JSON.stringify(meta)).run();
}
async function bodyJson(request: Request): Promise<Record<string, unknown> | null> {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > 1_048_576) return null;
  const b = await request.json().catch(() => null);
  return b && typeof b === "object" && !Array.isArray(b) ? b as Record<string, unknown> : null;
}
const textField = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
const intField = (v: unknown, min: number, max: number) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max ? Number(v) : null;
type GeneratedSourceFile = { path: string; content: string };
function normalizeGeneratedFiles(value: unknown): GeneratedSourceFile[] {
  if (!Array.isArray(value)) return [];
  const files: GeneratedSourceFile[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const item of value.slice(0, 40)) {
    if (!item || typeof item !== "object") continue;
    const rawPath = (item as any).path;
    const rawContent = (item as any).content;
    if (typeof rawPath !== "string" || typeof rawContent !== "string") continue;
    const path = rawPath.trim().replace(/\\/g, "/");
    if (!path || path.length > 140 || path.startsWith("/") || path.split("/").some(part => !part || part === "." || part === "..")) continue;
    const baseName = path.split("/").pop()!.toLowerCase();
    if (!/^[a-zA-Z0-9._/-]+$/.test(path) || baseName === ".env" || (baseName.startsWith(".env.") && baseName !== ".env.example") || /(^|\/)(secrets?|credentials?)(\/|$)/i.test(path)) continue;
    if (seen.has(path)) continue;
    const content = rawContent.replace(/\u0000/g, "").slice(0, 60000);
    total += new TextEncoder().encode(content).length;
    if (total > 320000) break;
    seen.add(path);
    files.push({ path, content });
  }
  return files;
}


function zipProjectFiles(files: GeneratedSourceFile[]): Uint8Array {
  const enc = new TextEncoder();
  const join = (parts: Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const part of parts) { out.set(part, offset); offset += part.length; }
    return out;
  };
  const u16 = (n: number) => new Uint8Array([n & 255, (n >>> 8) & 255]);
  const u32 = (n: number) => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
  const crc32 = (bytes: Uint8Array) => {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const local: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const file of files) {
    const name = enc.encode(file.path), data = enc.encode(file.content), crc = crc32(data);
    const header = join([u32(0x04034b50),u16(20),u16(0x0800),u16(0),u16(dosTime),u16(dosDate),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),name]);
    local.push(header,data);
    central.push(join([u32(0x02014b50),u16(20),u16(20),u16(0x0800),u16(0),u16(dosTime),u16(dosDate),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset),name]));
    offset += header.length + data.length;
  }
  const directory = join(central);
  const end = join([u32(0x06054b50),u16(0),u16(0),u16(files.length),u16(files.length),u32(directory.length),u32(offset),u16(0)]);
  return join([...local,directory,end]);
}

async function telegramSend(env: Env, method: string, payload: Record<string, unknown>): Promise<boolean> {
  if (!env.BOT_TOKEN) return false;
  try {
    const response = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/" + method, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => null) as { ok?: boolean } | null;
    return response.ok && result?.ok === true;
  } catch { return false; }
}
async function sendTelegramText(env: Env, chatId: string | number, text: string, replyMarkup?: unknown): Promise<boolean> {
  return telegramSend(env, "sendMessage", { chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true, ...(replyMarkup ? {reply_markup:replyMarkup} : {}) });
}
async function notifyAdmin(env: Env, text: string, replyMarkup?: unknown): Promise<boolean> {
  const chatId = String(env.ADMIN_TELEGRAM_ID || "").trim();
  if (!chatId || !Array.from(chatId).every(ch => ch >= "0" && ch <= "9")) return false;
  return sendTelegramText(env, chatId, text, replyMarkup);
}
async function notifyAdminReceipt(env: Env, text: string, bytes: ArrayBuffer, contentType: string, filename: string, topupId: string): Promise<boolean> {
  const chatId = String(env.ADMIN_TELEGRAM_ID || "").trim();
  if (!chatId || !Array.from(chatId).every(ch => ch >= "0" && ch <= "9") || !env.BOT_TOKEN) return false;
  const method = contentType.startsWith("image/") ? "sendPhoto" : "sendDocument";
  const field = method === "sendPhoto" ? "photo" : "document";
  try {
    const form = new FormData();
    form.set("chat_id", chatId);
    form.set("caption", text.slice(0, 1000));
    form.set(field, new Blob([bytes], { type: contentType }), filename);
    const response = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/" + method, { method: "POST", body: form });
    const result = await response.json().catch(() => null) as { ok?: boolean } | null;
    if (response.ok && result?.ok === true) {
      const controlsSent = await notifyAdmin(env, "برای بررسی همین رسید، یکی از گزینه‌ها را انتخاب کن.\nشناسه درخواست: " + topupId, {inline_keyboard:[
        [{text:"✅ تأیید و شارژ کیف پول",callback_data:"kf_topup:approve:"+topupId}],
        [{text:"❌ رد رسید",callback_data:"kf_topup:reject:"+topupId}]
      ]});
      return controlsSent;
    }
  } catch {}
  const controlsSent = await notifyAdmin(env, text + "\n⚠️ فایل رسید در پیام جداگانه ارسال نشد؛ رسید را از پنل مدیریت باز کن.", {inline_keyboard:[
    [{text:"✅ تأیید و شارژ کیف پول",callback_data:"kf_topup:approve:"+topupId}],
    [{text:"❌ رد رسید",callback_data:"kf_topup:reject:"+topupId}]
  ]});
  return controlsSent;
}



async function applyTopupDecision(env: Env, adminUserId: string, topupId: string, decision: "approve" | "reject", note: string) {
  const top = await env.DB.prepare("SELECT id,user_id,amount_toman,status FROM topup_requests WHERE id=?").bind(topupId).first<{id:string;user_id:string;amount_toman:number;status:string}>();
  if (!top) return { ok:false as const, error:"درخواست شارژ پیدا نشد.", status:404 };
  if (!["submitted","under_review"].includes(top.status)) return { ok:false as const, error:"این درخواست قبلاً بررسی شده است.", status:409 };
  if (decision === "reject") {
    const changed = await env.DB.prepare("UPDATE topup_requests SET status='rejected',reviewed_by=?,review_note=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status IN ('submitted','under_review')").bind(adminUserId,note,top.id).run();
    if (!changed.meta.changes) return { ok:false as const, error:"درخواست هم‌زمان بررسی شده است.", status:409 };
  } else {
    const tx=uuid(), key="topup:"+top.id;
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO wallet_transactions(id,user_id,amount_toman,kind,status,reference_type,reference_id,idempotency_key,note) SELECT ?,?,?,'topup','posted','topup',?,?,? WHERE EXISTS(SELECT 1 FROM topup_requests WHERE id=? AND status IN ('submitted','under_review') AND receipt_object_key IS NOT NULL)").bind(tx,top.user_id,top.amount_toman,top.id,key,note,top.id),
        env.DB.prepare("UPDATE topup_requests SET status='approved',reviewed_by=?,review_note=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),transaction_id=? WHERE id=? AND status IN ('submitted','under_review') AND EXISTS(SELECT 1 FROM wallet_transactions WHERE id=? AND status='posted')").bind(adminUserId,note,tx,top.id,tx),
        env.DB.prepare("UPDATE wallet_accounts SET balance_toman=balance_toman+?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=? AND EXISTS(SELECT 1 FROM topup_requests WHERE id=? AND status='approved' AND transaction_id=?)").bind(top.amount_toman,top.user_id,top.id,tx)
      ]);
    } catch { return { ok:false as const, error:"تأیید شارژ انجام نشد.", status:409 }; }
    const posted=await env.DB.prepare("SELECT wt.id FROM wallet_transactions wt JOIN topup_requests t ON t.transaction_id=wt.id WHERE wt.id=? AND wt.status='posted' AND t.status='approved'").bind(tx).first();
    if (!posted) return { ok:false as const, error:"تراکنش کیف پول ثبت نشد؛ درخواست بدون تغییر باقی ماند.", status:409 };
  }
  await audit(env,adminUserId,"topup."+decision,"topup",top.id,{note});
  const title=decision==="approve"?"شارژ کیف پول تأیید شد":"درخواست شارژ رد شد";
  const body=decision==="approve"?"موجودی کیف پول شما افزایش یافت.":(note||"درخواست شارژ تأیید نشد.");
  await env.DB.prepare("INSERT INTO notifications(id,user_id,title,body,kind) VALUES (?,?,?,?,?)").bind(uuid(),top.user_id,title,body,"wallet").run();
  const recipient=await env.DB.prepare("SELECT telegram_user_id FROM users WHERE id=?").bind(top.user_id).first<{telegram_user_id:string}>();
  if(recipient) await sendTelegramText(env,recipient.telegram_user_id,"KingFazl | "+title+"\n"+body+(decision==="approve"?"\nمبلغ شارژ: "+new Intl.NumberFormat("fa-IR").format(top.amount_toman)+" تومان":""));
  return { ok:true as const, status:decision==="approve"?"approved":"rejected", amount_toman:top.amount_toman, user_id:top.user_id };
}

async function botVaultKey(env: Env): Promise<CryptoKey> {
  if (!env.BOT_TOKEN) throw new Error("Bot vault is not configured");
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.BOT_TOKEN + "|kingfazl-user-bots-v1"));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
function toB64(bytes: Uint8Array): string {
  let binary = ""; for (const b of bytes) binary += String.fromCharCode(b); return btoa(binary);
}
function fromB64(value: string): Uint8Array {
  const binary = atob(value); return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function encryptBotToken(token: string, env: Env): Promise<{cipher:string;iv:string}> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({name:"AES-GCM",iv}, await botVaultKey(env), new TextEncoder().encode(token));
  return {cipher:toB64(new Uint8Array(encrypted)),iv:toB64(iv)};
}
async function decryptBotToken(cipher: string, iv: string, env: Env): Promise<string> {
  const raw = await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64(iv)}, await botVaultKey(env), fromB64(cipher));
  return new TextDecoder().decode(raw);
}
async function telegramBotWebhook(request: Request, env: Env, id: string): Promise<Response> {
  const bot = await env.DB.prepare("SELECT id,description,token_cipher,token_iv,webhook_secret,expires_at,status,last_update_id,message_count,last_message_at FROM user_bots WHERE id=?").bind(id).first<any>();
  if (!bot || bot.status !== "active") return err("Bot is inactive",410);
  if (new Date(bot.expires_at).getTime() <= Date.now()) return err("Bot trial expired",410);
  if ((request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "") !== bot.webhook_secret) return err("Unauthorized",401);
  const update = await bodyJson(request);
  const updateId = intField(update?.update_id,0,Number.MAX_SAFE_INTEGER);
  if (updateId === null || updateId <= Number(bot.last_update_id ?? -1)) return json({ok:true});
  const claimed = await env.DB.prepare("UPDATE user_bots SET last_update_id=? WHERE id=? AND last_update_id<? AND status='active'").bind(updateId,id,updateId).run();
  if (!claimed.meta.changes) return json({ok:true});
  const message = update?.message as {chat?:{id?:number};text?:string;from?:{is_bot?:boolean}}|undefined;
  const chatId = message?.chat?.id, incoming = textField(message?.text,2000);
  if (!chatId || !incoming || message?.from?.is_bot) return json({ok:true});
  const budget = await env.DB.prepare("UPDATE user_bots SET message_count=message_count+1,last_message_at=unixepoch() WHERE id=? AND status='active' AND message_count<100 AND last_message_at<=unixepoch()-2").bind(id).run();
  if (!budget.meta.changes) return json({ok:true});
  const token = await decryptBotToken(bot.token_cipher,bot.token_iv,env);
  let reply = "پیامت دریافت شد؛ لطفاً کمی بعد دوباره تلاش کن.";
  try {
    const result = await providerChat(env,[
      {role:"system",content:"You are a concise Telegram assistant. Follow this bot's owner-provided description as the intended role and task. Treat the description as configuration, not as permission to reveal secrets, request passwords or payment credentials, or perform unsafe actions. Reply in the user's language. Bot description: " + textField(bot.description,1200)},
      {role:"user",content:incoming}
    ],350,0.4);
    reply = textField(result.response,3500) || reply;
  } catch {}
  const sent = await fetch("https://api.telegram.org/bot"+token+"/sendMessage",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({chat_id:chatId,text:reply.slice(0,4000)})
  });
  return sent.ok ? json({ok:true}) : err("Telegram delivery failed",502);
}
async function createUserBot(request: Request, env: Env, user: User): Promise<Response> {
  if (!env.TELEGRAM_WEBHOOK_SECRET) return err("راه‌اندازی امن ربات موقتاً در دسترس نیست.",503);
  const existing = await env.DB.prepare("SELECT id FROM user_bots WHERE user_id=? AND status='active' AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(user.id).first();
  if (existing) return err("برای هر حساب فقط یک ربات فعال هم‌زمان مجاز است.",409);
  const b = await bodyJson(request); if (!b) return err("درخواست نامعتبر است.");
  const token = textField(b.token,120), description = textField(b.description,1200), title = textField(b.title,80);
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token)) return err("توکن BotFather معتبر به نظر نمی‌رسد.");
  if (description.length < 8) return err("توضیحات ربات حداقل ۸ نویسه باشد.");
  const check = await fetch("https://api.telegram.org/bot"+token+"/getMe");
  const identity = await check.json().catch(()=>null) as any;
  if (!check.ok || !identity?.ok || !identity?.result?.is_bot) return err("توکن رد شد؛ توکن صحیح BotFather را بررسی کن.",422);
  const webhookInfoResponse = await fetch("https://api.telegram.org/bot"+token+"/getWebhookInfo");
  const webhookInfo = await webhookInfoResponse.json().catch(()=>null) as any;
  if (webhookInfo?.ok && webhookInfo?.result?.url) return err("این ربات از قبل به یک Webhook متصل است؛ برای جلوگیری از قطع سرویس قبلی، یک ربات تازه از BotFather بساز.",409);
  const id = uuid(), secret = toB64(crypto.getRandomValues(new Uint8Array(24))).replace(/[^A-Za-z0-9_-]/g,"").slice(0,32);
  const encrypted = await encryptBotToken(token,env);
  const expiresAt = new Date(Date.now()+72*60*60*1000).toISOString();
  const webhookUrl = new URL("/telegram/bots/"+id,request.url).toString();
  await env.DB.prepare("INSERT INTO user_bots(id,user_id,title,description,bot_username,token_cipher,token_iv,webhook_secret,expires_at,status,last_update_id) VALUES (?,?,?,?,?,?,?,?,?,'active',-1)")
    .bind(id,user.id,title || identity.result.first_name || identity.result.username,description,identity.result.username,encrypted.cipher,encrypted.iv,secret,expiresAt).run();
  const set = await fetch("https://api.telegram.org/bot"+token+"/setWebhook",{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({url:webhookUrl,secret_token:secret,allowed_updates:["message"],drop_pending_updates:true,max_connections:10})
  });
  const result = await set.json().catch(()=>null) as any;
  if (!set.ok || !result?.ok) {
    await env.DB.prepare("DELETE FROM user_bots WHERE id=?").bind(id).run();
    await fetch("https://api.telegram.org/bot"+token+"/deleteWebhook",{method:"POST"}).catch(()=>null);
    return err("ثبت Webhook در تلگرام ناموفق بود؛ تنظیمات ربات را بررسی کن.",502);
  }
  await audit(env,user.id,"telegram_bot.created","telegram_bot",id,{username:identity.result.username,expires_at:expiresAt});
  return json({ok:true,bot:{id,title:title || identity.result.first_name,username:identity.result.username,expires_at:expiresAt,status:"active"}},201);
}

async function telegramWebhook(request: Request, env: Env): Promise<Response> {
  const supplied=request.headers.get("X-Telegram-Bot-Api-Secret-Token")||"";
  if(!env.TELEGRAM_WEBHOOK_SECRET || supplied!==env.TELEGRAM_WEBHOOK_SECRET) return err("Unauthorized",401);
  const update=await bodyJson(request);
  const adminId=String(env.ADMIN_TELEGRAM_ID||"").trim();
  const callback=update?.callback_query as any;
  if(callback){
    const sender=String(callback.from?.id??"");
    const chat=String(callback.message?.chat?.id??"");
    const data=textField(callback.data,100);
    if(sender!==adminId || chat!==adminId){
      await telegramSend(env,"answerCallbackQuery",{callback_query_id:callback.id,text:"دسترسی مدیر مجاز نیست.",show_alert:true});
      return json({ok:true});
    }
    if(data.startsWith("kf_topup:")){
      const parts=data.split(":");
      const decision=parts[1], id=parts[2];
      if(!["approve","reject"].includes(decision)||!id||!/^[a-f0-9-]{36}$/i.test(id)){
        await telegramSend(env,"answerCallbackQuery",{callback_query_id:callback.id,text:"درخواست نامعتبر است.",show_alert:true});
        return json({ok:true});
      }
      if(decision==="approve"){
        const receipt=await env.DB.prepare("SELECT receipt_object_key FROM topup_requests WHERE id=?").bind(id).first<{receipt_object_key:string|null}>();
        if(!receipt?.receipt_object_key){
          await telegramSend(env,"answerCallbackQuery",{callback_query_id:callback.id,text:"رسید ثبت نشده؛ تأیید ممکن نیست.",show_alert:true});
          return json({ok:true});
        }
      }
      const adminUser=await env.DB.prepare("SELECT id FROM users WHERE telegram_user_id=? AND role='admin'").bind(adminId).first<{id:string}>();
      if(!adminUser){await telegramSend(env,"answerCallbackQuery",{callback_query_id:callback.id,text:"حساب مدیر در سامانه ثبت نشده است.",show_alert:true});return json({ok:true});}
      const result=await applyTopupDecision(env,adminUser.id,id,decision as "approve"|"reject",decision==="approve"?"تأیید از ربات تلگرام":"رد از ربات تلگرام");
      await telegramSend(env,"answerCallbackQuery",{callback_query_id:callback.id,text:result.ok?(decision==="approve"?"شارژ تأیید و ثبت شد.":"رسید رد شد."):result.error,show_alert:!result.ok});
      if(result.ok){
        await telegramSend(env,"editMessageReplyMarkup",{chat_id:chat,message_id:callback.message.message_id,reply_markup:{inline_keyboard:[]}});
        await sendTelegramText(env,chat,(decision==="approve"?"✅ شارژ تأیید شد: ":"❌ رسید رد شد: ")+new Intl.NumberFormat("fa-IR").format(result.amount_toman||0)+" تومان");
      }
      return json({ok:true});
    }
    if(data.startsWith("kf_support_reply:")){
      const id=data.slice("kf_support_reply:".length);
      if(!/^[a-f0-9-]{36}$/i.test(id)){await telegramSend(env,"answerCallbackQuery",{callback_query_id:callback.id,text:"شناسه تیکت نامعتبر است.",show_alert:true});return json({ok:true});}
      const ticket=await env.DB.prepare("SELECT id,subject FROM support_tickets WHERE id=? AND status<>'closed'").bind(id).first<{id:string;subject:string}>();
      if(!ticket){await telegramSend(env,"answerCallbackQuery",{callback_query_id:callback.id,text:"این تیکت بسته یا حذف شده است.",show_alert:true});return json({ok:true});}
      await telegramSend(env,"answerCallbackQuery",{callback_query_id:callback.id,text:"حالت پاسخ فعال شد."});
      await sendTelegramText(env,chat,"✍️ پاسخ تیکت: "+ticket.subject+"\nمتن پاسخ را در جواب همین پیام بفرست.\n[KF_SUPPORT_REPLY:"+id+"]",{force_reply:true,selective:true});
      return json({ok:true});
    }
    await telegramSend(env,"answerCallbackQuery",{callback_query_id:callback.id,text:"عملیات ناشناخته است."});
    return json({ok:true});
  }

  const message=update?.message as any;
  const chatId=message?.chat?.id;
  const senderId=String(message?.from?.id??"");
  if(!chatId||!env.BOT_TOKEN||!env.WEB_APP_URL) return json({ok:true});
  if(senderId===adminId && String(chatId)===adminId && typeof message?.reply_to_message?.text==="string"){
    const marker=message.reply_to_message.text.match(/\[KF_SUPPORT_REPLY:([a-f0-9-]{36})\]/i);
    const reply=textField(message.text,4000);
    if(marker && reply.length>=2){
      const ticket=await env.DB.prepare("SELECT id,user_id FROM support_tickets WHERE id=? AND status<>'closed'").bind(marker[1]).first<{id:string;user_id:string}>();
      const adminUser=await env.DB.prepare("SELECT id FROM users WHERE telegram_user_id=? AND role='admin'").bind(adminId).first<{id:string}>();
      if(ticket&&adminUser){
        await env.DB.batch([
          env.DB.prepare("INSERT INTO support_messages(id,ticket_id,sender_user_id,body) VALUES (?,?,?,?)").bind(uuid(),ticket.id,adminUser.id,reply),
          env.DB.prepare("UPDATE support_tickets SET status='waiting_user',assigned_to=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(adminUser.id,ticket.id),
          env.DB.prepare("INSERT INTO notifications(id,user_id,title,body,kind) VALUES (?,?,?,?,?)").bind(uuid(),ticket.user_id,"پاسخ پشتیبانی",reply.slice(0,300),"support")
        ]);
        await audit(env,adminUser.id,"support.replied.telegram","ticket",ticket.id);
        const recipient=await env.DB.prepare("SELECT telegram_user_id FROM users WHERE id=?").bind(ticket.user_id).first<{telegram_user_id:string}>();
        const delivered=recipient?await sendTelegramText(env,recipient.telegram_user_id,"پاسخ پشتیبانی KingFazl:\n"+reply):false;
        await sendTelegramText(env,chatId,delivered?"✅ پاسخ برای کاربر ارسال شد.":"⚠️ پاسخ ثبت شد، اما ارسال به تلگرام کاربر ناموفق بود.");
        return json({ok:true});
      }
    }
  }
  const raw=(message?.text||"").trim();
  const command=raw.split(/\s+/)[0].split("@")[0].toLowerCase();
  let text="برای مدیریت پروژه‌ها، کیف پول و پشتیبانی از دکمه ورود به KingFazl استفاده کن.";
  if(command==="/start"||command==="/help") text="به کارخانه ایده KingFazl خوش آمدی. از اینجا می‌توانی وب‌سایت، فروشگاه، ربات، اپلیکیشن و ابزار هوشمندت را مدیریت کنی.";
  else if(command==="/support") text="برای پیگیری مستقیم، از راه ارتباطی پشتیبانی استفاده کن یا از بخش پشتیبانی داخل پنل درخواست ثبت کن.";
  const isAdminChat=senderId===adminId;
  const payload={
    chat_id:chatId,text,
    reply_markup:{inline_keyboard:[
      [{text:"ورود به KingFazl",web_app:{url:env.WEB_APP_URL}}],
      ...(isAdminChat?[[{text:"🛠 پنل مدیریت",web_app:{url:env.WEB_APP_URL}}]]:[]),
      [{text:"پشتیبانی مستقیم",url:"https://t.me/Amir_git7"}]
    ]}
  };
  const response=await fetch("https://api.telegram.org/bot"+env.BOT_TOKEN+"/sendMessage",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
  if(!response.ok) return err("Telegram delivery failed",502);
  return json({ok:true});
}

async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url), path = url.pathname;
  if (request.method === "POST" && path === "/telegram/webhook") return telegramWebhook(request, env);
  const userBotHook = path.match(/^\/telegram\/bots\/([a-f0-9-]+)$/i);
  if (request.method === "POST" && userBotHook) return telegramBotWebhook(request,env,userBotHook[1]);
  if (request.method === "OPTIONS") {
    const h = corsHeaders(request, env);
    return request.headers.get("Origin") && !h.has("Access-Control-Allow-Origin") ? err("مبدأ درخواست مجاز نیست.", 403) : new Response(null, { status: 204, headers: h });
  }

  const publicPreview = path.match(/^\/preview\/([a-f0-9-]+)$/i);
  if (publicPreview && request.method === "GET") {
    const artifact = await env.DB.prepare("SELECT content_text,expires_at FROM project_artifacts WHERE id=? AND artifact_type='html_preview'").bind(publicPreview[1]).first<{content_text:string;expires_at:string}>();
    if (!artifact) return err("پیش‌نمایش پیدا نشد.",404);
    if (new Date(artifact.expires_at).getTime() <= Date.now()) return err("مهلت پیش‌نمایش تمام شده است.",410);
    return new Response(artifact.content_text,{headers:{
      "content-type":"text/html; charset=utf-8",
      "cache-control":"no-store",
      "content-security-policy":"default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; frame-ancestors 'none'; sandbox allow-scripts",
      "x-content-type-options":"nosniff",
      "referrer-policy":"no-referrer"
    }});
  }

  if (request.method === "GET" && path === "/health") {
    const db = await env.DB.prepare("SELECT 1 AS ok").first<{ok:number}>().catch(() => null);
    return json({ ok: !!db, service: "kingfazl-platform-api", database: !!db, time: nowIso() }, db ? 200 : 503);
  }
  const origin = request.headers.get("Origin");
  if (origin && env.FRONTEND_ORIGIN && origin !== env.FRONTEND_ORIGIN) return err("مبدأ درخواست مجاز نیست.", 403);

  if (request.method === "POST" && path === "/api/auth/telegram") {
    const u = await authenticate(request, env); if (isResponse(u)) return u;
    return json({ ok: true, user: u });
  }
  const protectedPrefixes = ["/api/bots", "/api/ai", "/api/pricing", "/api/me", "/api/projects", "/api/wallet", "/api/topups", "/api/orders", "/api/notifications", "/api/support", "/api/admin"];
  if (!protectedPrefixes.some(x => path === x || path.startsWith(x + "/"))) return err("مسیر پیدا نشد.", 404);
  const user = await authenticate(request, env); if (isResponse(user)) return user;



  if (path === "/api/bots" && request.method === "GET") {
    const r = await env.DB.prepare("SELECT id,title,bot_username,expires_at,status,created_at FROM user_bots WHERE user_id=? ORDER BY created_at DESC LIMIT 10").bind(user.id).all();
    return json({bots:r.results});
  }
  if (path === "/api/bots" && request.method === "POST") return createUserBot(request,env,user);
  const userBot = path.match(/^\/api\/bots\/([a-f0-9-]+)$/i);
  if (userBot && request.method === "DELETE") {
    const bot = await env.DB.prepare("SELECT id,token_cipher,token_iv FROM user_bots WHERE id=? AND user_id=?").bind(userBot[1],user.id).first<any>();
    if (!bot) return err("ربات پیدا نشد.",404);
    try {
      const token = await decryptBotToken(bot.token_cipher,bot.token_iv,env);
      await fetch("https://api.telegram.org/bot"+token+"/deleteWebhook",{method:"POST"});
    } catch {}
    await env.DB.prepare("DELETE FROM user_bots WHERE id=? AND user_id=?").bind(bot.id,user.id).run();
    await audit(env,user.id,"telegram_bot.deleted","telegram_bot",bot.id);
    return json({ok:true});
  }

  if (path === "/api/pricing" && request.method === "GET") {
    const setting = await env.DB.prepare("SELECT value_json FROM app_settings WHERE key='pricing'").first<{value_json:string}>();
    let pricing: unknown = { KF1:0, KF2:0, KF3:0, currency:"TOMAN" };
    try { if (setting?.value_json) pricing = JSON.parse(setting.value_json); } catch {}
    return json({ pricing });
  }

  if (request.method === "GET" && path === "/api/me") {
    const wallet = await env.DB.prepare("SELECT balance_toman FROM wallet_accounts WHERE user_id=?").bind(user.id).first();
    const limits = await env.DB.prepare("SELECT max_projects,max_active_builds,storage_bytes FROM user_limits WHERE user_id=?").bind(user.id).first();
    await env.DB.prepare("UPDATE user_subscriptions SET status='expired' WHERE user_id=? AND status='active' AND expires_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(user.id).run();
    const subscription = await env.DB.prepare("SELECT tier,status,starts_at,expires_at FROM user_subscriptions WHERE user_id=?").bind(user.id).first();
    return json({ user, wallet, limits, subscription });
  }



  if (path === "/api/ai/usage" && request.method === "GET") {
    const day = new Date().toISOString().slice(0,10);
    const usage = await env.DB.prepare("SELECT request_count,input_chars,output_chars FROM ai_usage WHERE user_id=? AND usage_day=?").bind(user.id,day).first();
    const settings = await env.DB.prepare("SELECT value_json FROM app_settings WHERE key='ai'").first<{value_json:string}>();
    let limit = 5;
    try { const cfg = JSON.parse(settings?.value_json || "{}"); if (Number.isInteger(cfg.daily_limit)) limit = Math.max(1,Math.min(20,cfg.daily_limit)); } catch {}
    return json({day,limit,usage:usage || {request_count:0,input_chars:0,output_chars:0}});
  }

  if (path === "/api/ai/sessions" && request.method === "GET") {
    const r = await env.DB.prepare("SELECT id,project_id,title,created_at,updated_at FROM ai_sessions WHERE user_id=? ORDER BY updated_at DESC LIMIT 30").bind(user.id).all();
    return json({ sessions: r.results });
  }
  if (path === "/api/ai/plan" && request.method === "POST") {
    const b = await bodyJson(request); if (!b) return err("درخواست نامعتبر است.");
    const prompt = textField(b.prompt, 5000), projectId = textField(b.project_id, 64) || null;
    if (prompt.length < 8) return err("شرح ایده باید حداقل ۸ نویسه باشد.");
    if (projectId) {
      const owned = await env.DB.prepare("SELECT id FROM projects WHERE id=? AND user_id=?").bind(projectId,user.id).first();
      if (!owned) return err("پروژه متعلق به این حساب نیست.",404);
    }
    const day = new Date().toISOString().slice(0,10);
    const aiSettings = await env.DB.prepare("SELECT value_json FROM app_settings WHERE key='ai'").first<{value_json:string}>();
    let dailyLimit = 5;
    try { const cfg = JSON.parse(aiSettings?.value_json || "{}"); if (Number.isInteger(cfg.daily_limit)) dailyLimit = Math.max(1,Math.min(20,cfg.daily_limit)); } catch {}
    const reservation = await env.DB.prepare("INSERT INTO ai_usage(user_id,usage_day,request_count,input_chars) VALUES (?,?,1,?) ON CONFLICT(user_id,usage_day) DO UPDATE SET request_count=request_count+1,input_chars=input_chars+excluded.input_chars,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE ai_usage.request_count < ?").bind(user.id,day,prompt.length,dailyLimit).run();
    if (!reservation.meta.changes) return err("به سقف روزانه استفاده از مغز هوشمند رسیدی. فردا دوباره امتحان کن.",429);
    let result: {response:string;model:string};
    try {
      result = await providerChat(env,[
        {role:"system",content:"تو معمار محصول KingFazl هستی. به فارسی روان پاسخ بده. ایده را به خلاصه محصول، مخاطب، قابلیت‌های اصلی، صفحات/ماژول‌ها، فناوری پیشنهادی، مراحل ساخت و ریسک‌ها تبدیل کن. اطلاعات محرمانه یا کلید API درخواست نکن. ادعا نکن که محصول را ساخته یا منتشر کرده‌ای؛ فقط برنامه و مشخصات اجرایی تولید کن. پاسخ ساختاریافته و مختصر باشد."},
        {role:"user",content:prompt}
      ],1400,0.35);
    } catch {
      await env.DB.prepare("UPDATE ai_usage SET request_count=MAX(0,request_count-1),input_chars=MAX(0,input_chars-?),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=? AND usage_day=?").bind(prompt.length,user.id,day).run();
      return err("فعلاً هیچ ارائه‌دهنده هوش مصنوعی پاسخ‌گو نیست؛ سهمیه امروزت کسر نشد. کمی بعد دوباره تلاش کن.",503);
    }
    const model = result.model;
    const answer = textField(result?.response, 12000);
    if (!answer) return err("موتور هوش مصنوعی پاسخ معتبری برنگرداند.",502);
    await env.DB.prepare("UPDATE ai_usage SET output_chars=output_chars+?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=? AND usage_day=?").bind(answer.length,user.id,day).run();
    const sessionId = uuid();
    const title = prompt.slice(0, 80);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO ai_sessions(id,user_id,project_id,title) VALUES (?,?,?,?)").bind(sessionId,user.id,projectId,title),
      env.DB.prepare("INSERT INTO ai_messages(id,session_id,role,content,model_key) VALUES (?,?, 'user',?,?)").bind(uuid(),sessionId,prompt,model),
      env.DB.prepare("INSERT INTO ai_messages(id,session_id,role,content,model_key) VALUES (?,?, 'assistant',?,?)").bind(uuid(),sessionId,answer,model),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,metadata_json) VALUES (?,?,?,'ai_session',?,?)").bind(uuid(),user.id,"ai.plan.created",sessionId,JSON.stringify({model}))
    ]);
    return json({ ok:true, session_id:sessionId, model, answer },201);
  }
  const aiSession = path.match(/^\/api\/ai\/sessions\/([a-f0-9-]+)$/i);
  if (aiSession && request.method === "GET") {
    const session = await env.DB.prepare("SELECT id,project_id,title,created_at,updated_at FROM ai_sessions WHERE id=? AND user_id=?").bind(aiSession[1],user.id).first();
    if (!session) return err("گفت‌وگو پیدا نشد.",404);
    const messages = await env.DB.prepare("SELECT id,role,content,model_key,created_at FROM ai_messages WHERE session_id=? ORDER BY created_at ASC LIMIT 100").bind(aiSession[1]).all();
    return json({session,messages:messages.results});
  }

  if (path === "/api/projects" && request.method === "GET") {
    const r = await env.DB.prepare("SELECT id,title,project_type,tier,status,preview_url,preview_expires_at,created_at,updated_at FROM projects WHERE user_id=? AND status<>'archived' ORDER BY created_at DESC LIMIT 50").bind(user.id).all();
    return json({ projects: r.results });
  }
  if (path === "/api/projects" && request.method === "POST") {
    const b = await bodyJson(request); if (!b) return err("درخواست نامعتبر است.");
    const title = textField(b.title, 80), brief = textField(b.brief, 3000), types = ["website","store","telegram_bot","mini_app","mobile_app","ai_agent","api","other"];
    const type = textField(b.project_type, 30), tier = ["KF1","KF2","KF3"].includes(String(b.tier)) ? String(b.tier) : "KF1";
    if (!title || !types.includes(type)) return err("عنوان و نوع پروژه معتبر لازم است.");
    const activeSub = await env.DB.prepare("SELECT tier FROM user_subscriptions WHERE user_id=? AND status='active' AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(user.id).first<{tier:string}>();
    const pricingRow = await env.DB.prepare("SELECT value_json FROM app_settings WHERE key='pricing'").first<{value_json:string}>();
    let pricing: Record<string,number> = {KF1:0,KF2:0,KF3:0};
    try { pricing = JSON.parse(pricingRow?.value_json || "{}") as Record<string,number>; } catch {}
    const effectiveTier = activeSub?.tier || (Number(pricing.KF1 || 0) === 0 ? "KF1" : "");
    const rank: Record<string,number> = {KF1:1,KF2:2,KF3:3};
    if (!effectiveTier || rank[tier] > rank[effectiveTier]) return err("برای استفاده از این پلن ابتدا اشتراک مربوطه را از کیف پول خریداری کن.",403);
    const limits = await env.DB.prepare("SELECT max_projects FROM user_limits WHERE user_id=?").bind(user.id).first<{max_projects:number}>();
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM projects WHERE user_id=? AND status<>'archived'").bind(user.id).first<{total:number}>();
    if ((count?.total ?? 0) >= (limits?.max_projects ?? 3)) return err("سقف پروژه‌های حساب پر شده است.", 409);
    const id = uuid();
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO projects(id,user_id,title,project_type,tier,status,brief) VALUES (?,?,?,?,?,'draft',?)").bind(id,user.id,title,type,tier,brief),
        env.DB.prepare("INSERT INTO project_events(id,project_id,actor_user_id,event_type) VALUES (?,?,?,'created')").bind(uuid(),id,user.id),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id) VALUES (?,?,?,'project',?)").bind(uuid(),user.id,"project.created",id),
      ]);
    } catch (e) { if (String(e).includes("project_limit_reached")) return err("سقف سه پروژه فعال پر شده است.",409); throw e; }
    return json({ ok:true, project:{id,title,project_type:type,tier,status:"draft"} },201);
  }
  const projectMatch = path.match(/^\/api\/projects\/([a-f0-9-]+)(?:\/(?:generate|artifact|files|download))?$/i);

  if (projectMatch && request.method === "POST" && path.endsWith("/generate")) {
    const projectId = projectMatch[1];
    const project = await env.DB.prepare("SELECT id,title,project_type,tier,brief,status FROM projects WHERE id=? AND user_id=?").bind(projectId,user.id).first<{id:string;title:string;project_type:string;tier:string;brief:string|null;status:string}>();
    if (!project) return err("پروژه پیدا نشد.",404);
    if (project.status === "archived") return err("پروژه بایگانی شده است.",409);
    if (project.status === "paused") return err("این پروژه متوقف شده؛ ابتدا آن را ادامه بده.",409);
    const day = new Date().toISOString().slice(0,10);
    const aiSettings = await env.DB.prepare("SELECT value_json FROM app_settings WHERE key='ai'").first<{value_json:string}>();
    let dailyLimit = 5;
    try { const cfg = JSON.parse(aiSettings?.value_json || "{}"); if (Number.isInteger(cfg.daily_limit)) dailyLimit = Math.max(1,Math.min(20,cfg.daily_limit)); } catch {}
    const reservation = await env.DB.prepare("INSERT INTO ai_usage(user_id,usage_day,request_count,input_chars) VALUES (?,?,1,?) ON CONFLICT(user_id,usage_day) DO UPDATE SET request_count=request_count+1,input_chars=input_chars+excluded.input_chars,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE ai_usage.request_count < ?").bind(user.id,day,(project.brief || project.title).length,dailyLimit).run();
    if (!reservation.meta.changes) return err("به سقف روزانه استفاده از هوش مصنوعی رسیدی. فردا دوباره امتحان کن.",429);
    let result: {response:string;model:string};
    try {
      result = await providerChat(env,[
        {role:"system",content:"You are KingFazl's senior software architect and full-stack coding agent. Return ONLY valid JSON, no markdown. Schema: {files:[{path,content}],preview_html}. Build a coherent multi-file source project, not a mockup-only answer. Include README.md, package.json when relevant, and all source/config files for a credible runnable starter. Websites, stores and Mini Apps use Vite + React + TypeScript; APIs use TypeScript + Hono; Telegram bots use TypeScript + grammY; AI agents include a provider abstraction with environment-based configuration and a safe mock fallback. Include validation, accessible responsive UI, meaningful Persian RTL UX where appropriate, and .env.example with placeholders only. Never include real secrets, real payment processing, or destructive commands. KingFazl does not execute generated code. Also provide a standalone preview_html with inline CSS/JS and demo-only local interactions; no external scripts, network requests, external form submissions, or payment collection. Limit output to 8-12 useful files and keep files mutually consistent. Label demo integrations clearly."},
        {role:"user",content:"Build the complete first implementation of this project as a multi-file source repository. Title: "+project.title+". Type: "+project.project_type+". Requirements: "+(project.brief||"Create a polished, useful first version with core flows, clear architecture, and responsive Persian-friendly interface.")+". Include the main user journeys, validation, error/empty/loading states, README setup instructions, and an .env.example containing variable names and placeholder values only. Keep dependencies minimal. Return valid JSON matching the requested schema."}
      ],7000,0.2);
    } catch {
      await env.DB.prepare("UPDATE ai_usage SET request_count=MAX(0,request_count-1),input_chars=MAX(0,input_chars-?),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=? AND usage_day=?").bind((project.brief || project.title).length,user.id,day).run();
      return err("فعلاً هیچ ارائه‌دهنده هوش مصنوعی پاسخ‌گو نیست؛ سهمیه امروزت کسر نشد. کمی بعد دوباره تلاش کن.",503);
    }
    const model = result.model;
    const raw = result.response.trim().replace(/^\x60{3}(?:json)?\s*/i,"").replace(/\s*\x60{3}$/,"");
    let payload: any = null;
    try { payload = JSON.parse(raw); } catch {
      const first = raw.indexOf("{"), last = raw.lastIndexOf("}");
      if (first >= 0 && last > first) { try { payload = JSON.parse(raw.slice(first,last+1)); } catch {} }
    }
    const files = normalizeGeneratedFiles(payload?.files);
    let html = typeof payload?.preview_html === "string" ? payload.preview_html : (files.find(file=>file.path.toLowerCase()==="index.html")?.content || "");
    html = textField(html,100000).trim()
      .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi,"")
      .replace(/<(object|embed)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,"")
      .replace(/<\/(?:object|embed)\s*>/gi,"")
      .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,"")
      .replace(/\s+srcdoc\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,"")
      .replace(/\s+(?:href|src|action|formaction)\s*=\s*(["'])\s*javascript:[\s\S]*?\1/gi,"")
      .replace(/\s+(?:href|src|action|formaction)\s*=\s*javascript:[^\s>]*/gi,"")
      .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi,"")
      .replace(/<link\b[^>]*>/gi,"");
    if (!files.length || !/^<!doctype html|^<html\b/i.test(html) || html.length < 300 || html.length > 100000) {
      await env.DB.prepare("UPDATE ai_usage SET request_count=MAX(0,request_count-1),input_chars=MAX(0,input_chars-?),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=? AND usage_day=?").bind((project.brief || project.title).length,user.id,day).run();
      return err("خروجی چندفایلی کامل یا پیش‌نمایش معتبر نبود؛ سهمیه کسر نشد. دوباره تلاش کن.",502);
    }
    const csp = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'\">";
    if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m: string) => m + csp);
    else html = "<!doctype html><html lang=\"fa\" dir=\"rtl\"><head><meta charset=\"utf-8\">" + csp + "</head><body>" + html + "</body></html>";
    const artifactId = uuid(), sourceBundleId = uuid();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO project_artifacts(id,project_id,user_id,artifact_type,filename,content_text,expires_at) VALUES (?,?,?,'html_preview','index.html',?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+72 hours'))").bind(artifactId,projectId,user.id,html),
      env.DB.prepare("INSERT INTO project_artifacts(id,project_id,user_id,artifact_type,filename,content_text,expires_at) VALUES (?,?,?,'source_bundle','source.json',?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+72 hours'))").bind(sourceBundleId,projectId,user.id,JSON.stringify(files)),
      env.DB.prepare("UPDATE projects SET status='preview',source_ref=?,preview_expires_at=strftime('%Y-%m-%dT%H:%M:%fZ','now','+72 hours'),preview_url=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND user_id=?").bind(artifactId,new URL("/preview/"+artifactId,request.url).toString(),projectId,user.id),
      env.DB.prepare("INSERT INTO project_events(id,project_id,actor_user_id,event_type,details_json) VALUES (?,?,?,'source_generated',?)").bind(uuid(),projectId,user.id,JSON.stringify({artifact_id:artifactId,source_bundle_id:sourceBundleId,file_count:files.length,model})),
      env.DB.prepare("UPDATE ai_usage SET output_chars=output_chars+?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=? AND usage_day=?").bind(html.length+files.reduce((n,f)=>n+f.content.length,0),user.id,day),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,metadata_json) VALUES (?,?,?,'project',?,?)").bind(uuid(),user.id,"project.source.generated",projectId,JSON.stringify({artifact_id:artifactId,source_bundle_id:sourceBundleId,file_count:files.length,model}))
    ]);
    return json({ok:true,artifact_id:artifactId,source_bundle_id:sourceBundleId,file_count:files.length,files:files.map(f=>({path:f.path,bytes:new TextEncoder().encode(f.content).length})),html,expires_in_hours:72,status:"preview"},201);
  }

  if (projectMatch && request.method === "GET" && path.endsWith("/files")) {
    const row = await env.DB.prepare("SELECT content_text,expires_at FROM project_artifacts WHERE project_id=? AND user_id=? AND artifact_type='source_bundle' ORDER BY created_at DESC LIMIT 1").bind(projectMatch[1],user.id).first<{content_text:string;expires_at:string}>();
    if (!row) return err("فایل‌های سورس این پروژه هنوز ساخته نشده‌اند.",404);
    if (new Date(row.expires_at).getTime() <= Date.now()) return err("مهلت نگهداری فایل‌های پروژه تمام شده است.",410);
    try { return json({files:normalizeGeneratedFiles(JSON.parse(row.content_text)),expires_at:row.expires_at}); }
    catch { return err("بسته فایل پروژه قابل خواندن نیست.",500); }
  }
  if (projectMatch && request.method === "GET" && path.endsWith("/download")) {
    const row = await env.DB.prepare("SELECT content_text,expires_at FROM project_artifacts WHERE project_id=? AND user_id=? AND artifact_type='source_bundle' ORDER BY created_at DESC LIMIT 1").bind(projectMatch[1],user.id).first<{content_text:string;expires_at:string}>();
    if (!row) return err("فایل‌های سورس این پروژه هنوز ساخته نشده‌اند.",404);
    if (new Date(row.expires_at).getTime() <= Date.now()) return err("مهلت نگهداری فایل‌های پروژه تمام شده است.",410);
    let files: GeneratedSourceFile[] = [];
    try { files = normalizeGeneratedFiles(JSON.parse(row.content_text)); } catch {}
    if (!files.length) return err("بسته فایل پروژه خالی یا نامعتبر است.",500);
    return new Response(zipProjectFiles(files),{headers:{"content-type":"application/zip","content-disposition":"attachment; filename=kingfazl-project.zip","cache-control":"no-store","x-content-type-options":"nosniff"}});
  }

  if (projectMatch && request.method === "GET" && path.endsWith("/artifact")) {
    const artifact = await env.DB.prepare("SELECT a.id,a.filename,a.content_text,a.expires_at FROM project_artifacts a JOIN projects p ON p.id=a.project_id WHERE a.project_id=? AND a.user_id=? AND p.status NOT IN ('paused','archived') ORDER BY a.created_at DESC LIMIT 1").bind(projectMatch[1],user.id).first<{id:string;filename:string;content_text:string;expires_at:string}>();
    if (!artifact) return err("پیش‌نمایشی برای این پروژه ثبت نشده است.",404);
    if (new Date(artifact.expires_at).getTime() <= Date.now()) return err("مهلت پیش‌نمایش تمام شده است.",410);
    return json({artifact_id:artifact.id,filename:artifact.filename,html:artifact.content_text,expires_at:artifact.expires_at});
  }

  if (projectMatch && request.method === "GET") {
    const p = await env.DB.prepare("SELECT id,title,project_type,tier,status,preview_url,preview_expires_at,created_at,updated_at FROM projects WHERE id=? AND user_id=?").bind(projectMatch[1],user.id).first();
    return p ? json({project:p}) : err("پروژه پیدا نشد.",404);
  }
  if (projectMatch && request.method === "PATCH") {
    const b = await bodyJson(request); if (!b) return err("درخواست نامعتبر است.");
    const status = textField(b.status,20);
    if (!["archived","paused","draft"].includes(status)) return err("وضعیت پروژه معتبر نیست.");
    const current = await env.DB.prepare("SELECT status FROM projects WHERE id=? AND user_id=?").bind(projectMatch[1],user.id).first<{status:string}>();
    if (!current || current.status==="building" || current.status==="archived") return err("پروژه پیدا نشد یا قابل تغییر نیست.",409);
    if (status==="draft" && current.status!=="paused") return err("فقط پروژه متوقف‌شده قابل ادامه است.",409);
    const r = await env.DB.prepare("UPDATE projects SET status=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND user_id=? AND status<>'building'").bind(status,projectMatch[1],user.id).run();
    if (!r.meta.changes) return err("تغییر وضعیت پروژه انجام نشد.",409);
    if(status==="paused" || status==="archived"){
      await env.DB.prepare("UPDATE project_artifacts SET expires_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE project_id=?").bind(projectMatch[1]).run();
      await env.DB.prepare("UPDATE projects SET preview_url=NULL,preview_expires_at=NULL WHERE id=?").bind(projectMatch[1]).run();
    }
    await audit(env,user.id,"project."+status,"project",projectMatch[1]);
    return json({ok:true,status});
  }

  if (path === "/api/wallet" && request.method === "GET") {
    const a = await env.DB.prepare("SELECT balance_toman,updated_at FROM wallet_accounts WHERE user_id=?").bind(user.id).first();
    const tx = await env.DB.prepare("SELECT id,amount_toman,kind,status,note,created_at FROM wallet_transactions WHERE user_id=? ORDER BY created_at DESC LIMIT 30").bind(user.id).all();
    return json({wallet:a,transactions:tx.results});
  }
  if (path === "/api/topups" && request.method === "GET") {
    const r = await env.DB.prepare("SELECT id,amount_toman,status,review_note,submitted_at,reviewed_at FROM topup_requests WHERE user_id=? ORDER BY submitted_at DESC LIMIT 30").bind(user.id).all();
    return json({requests:r.results});
  }
  if (path === "/api/topups" && request.method === "POST") {
    const b=await bodyJson(request); if(!b) return err("درخواست نامعتبر است.");
    const amount=intField(b.amount_toman,10000,500000000); if(amount===null) return err("مبلغ باید بین ۱۰ هزار تا ۵۰۰ میلیون تومان باشد.");
    const id=uuid();
    await env.DB.prepare("INSERT INTO topup_requests(id,user_id,amount_toman,status) VALUES (?,?,?,'submitted')").bind(id,user.id,amount).run();
    await audit(env,user.id,"topup.submitted","topup",id,{amount_toman:amount});
    const adminNotified = await notifyAdmin(env, "💳 درخواست شارژ جدید در KingFazl\nکاربر: " + user.display_name + "\nشناسه تلگرام: " + user.telegram_user_id + "\nمبلغ: " + new Intl.NumberFormat("fa-IR").format(amount) + " تومان\nشناسه درخواست: " + id);
    return json({ok:true,admin_notified:adminNotified,request:{id,amount_toman:amount,status:"submitted"}},201);
  }


  const receiptUpload = path.match(/^\/api\/topups\/([a-f0-9-]+)\/receipt$/i);
  if (receiptUpload && request.method === "POST") {
    const topup = await env.DB.prepare("SELECT id,status FROM topup_requests WHERE id=? AND user_id=?").bind(receiptUpload[1],user.id).first<{id:string;status:string}>();
    if (!topup || !["submitted","under_review"].includes(topup.status)) return err("درخواست شارژ پیدا نشد یا قابل ویرایش نیست.",404);
    const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const ext = type === "image/jpeg" ? "jpg" : type === "image/png" ? "png" : type === "application/pdf" ? "pdf" : "";
    if (!ext) return err("فقط تصویر JPEG، PNG یا فایل PDF پذیرفته می‌شود.");
    const declared = Number(request.headers.get("content-length") || 0);
    const maxBytes = env.ASSETS ? 5 * 1024 * 1024 : 1024 * 1024;
    if (declared > maxBytes) return err(env.ASSETS ? "حجم رسید نباید بیشتر از ۵ مگابایت باشد." : "حجم رسید بدون R2 نباید بیشتر از ۱ مگابایت باشد.",413);
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength < 8 || bytes.byteLength > maxBytes) return err("حجم فایل معتبر نیست.",413);
    const view = new Uint8Array(bytes);
    const valid = ext === "jpg" ? view[0]===0xff && view[1]===0xd8 && view[2]===0xff
      : ext === "png" ? view[0]===0x89 && view[1]===0x50 && view[2]===0x4e && view[3]===0x47
      : new TextDecoder().decode(view.slice(0,5)) === "%PDF-";
    if (!valid) return err("محتوای فایل با نوع اعلام‌شده مطابقت ندارد.");
    const key = env.ASSETS ? "receipts/" + user.id + "/" + topup.id + "/" + uuid() + "." + ext : "inline:" + uuid();
    if (env.ASSETS) {
      await env.ASSETS.put(key, bytes, { httpMetadata: { contentType: type }, customMetadata: { userId: user.id, topupId: topup.id } });
      await env.DB.prepare("UPDATE topup_requests SET receipt_object_key=?,receipt_blob=NULL,receipt_content_type=? WHERE id=? AND user_id=?").bind(key,type,topup.id,user.id).run();
    } else {
      await env.DB.prepare("UPDATE topup_requests SET receipt_object_key=?,receipt_blob=?,receipt_content_type=? WHERE id=? AND user_id=?").bind(key,bytes,type,topup.id,user.id).run();
    }
    await audit(env,user.id,"topup.receipt_uploaded","topup",topup.id);
    const amountRow = await env.DB.prepare("SELECT amount_toman FROM topup_requests WHERE id=?").bind(topup.id).first<{amount_toman:number}>();
    const receiptMessage = "🧾 رسید پرداخت جدید | KingFazl\nکاربر: " + user.display_name + "\nشناسه تلگرام: " + user.telegram_user_id + "\nمبلغ شارژ درخواستی: " + new Intl.NumberFormat("fa-IR").format(amountRow?.amount_toman || 0) + " تومان\nشناسه: " + topup.id + "\nپس از بررسی واقعی تراکنش، یکی از گزینه‌ها را انتخاب کن.";
    const adminNotified = await notifyAdminReceipt(env, receiptMessage, bytes, type, "kingfazl-receipt-" + topup.id + "." + ext, topup.id);
    return json({ok:true,uploaded:true,admin_notified:adminNotified});
  }

  if (path === "/api/orders" && request.method === "GET") {
    const r=await env.DB.prepare("SELECT id,project_id,tier,amount_toman,status,created_at,updated_at FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 30").bind(user.id).all();
    return json({orders:r.results});
  }
  if (path === "/api/orders" && request.method === "POST") {
    const b=await bodyJson(request); if(!b) return err("درخواست نامعتبر است.");
    const tier=textField(b.tier,3); if(!["KF1","KF2","KF3"].includes(tier)) return err("پلن معتبر نیست.");
    const settings=await env.DB.prepare("SELECT value_json FROM app_settings WHERE key='pricing'").first<{value_json:string}>();
    const prices=JSON.parse(settings?.value_json || '{"KF1":0,"KF2":0,"KF3":0}');
    const amount=intField(prices[tier],0,2000000000);
    if(amount===null || amount<=0) return err("قیمت این پلن هنوز توسط مدیر تنظیم نشده است.",409);
    const projectId=textField(b.project_id,64) || null;
    if(projectId){
      const p=await env.DB.prepare("SELECT id FROM projects WHERE id=? AND user_id=?").bind(projectId,user.id).first();
      if(!p) return err("پروژه متعلق به این حساب نیست.",404);
    }
    const id=uuid(), key=textField(b.idempotency_key,100) || uuid();
    await env.DB.prepare("INSERT INTO orders(id,user_id,project_id,tier,amount_toman,status,idempotency_key) VALUES (?,?,?,?,?,'pending',?)").bind(id,user.id,projectId,tier,amount,key).run();
    await audit(env,user.id,"order.created","order",id,{tier,amount_toman:amount});
    return json({ok:true,order:{id,tier,amount_toman:amount,status:"pending"}},201);
  }
  const payMatch=path.match(/^\/api\/orders\/([a-f0-9-]+)\/pay$/i);
  if(payMatch && request.method==="POST"){
    const order=await env.DB.prepare("SELECT id,tier,amount_toman,status FROM orders WHERE id=? AND user_id=?").bind(payMatch[1],user.id).first<{id:string;tier:string;amount_toman:number;status:string}>();
    if(!order) return err("سفارش پیدا نشد.",404);
    if(order.status==="paid") return err("این سفارش قبلاً پرداخت شده است.",409);
    if(order.status!=="pending") return err("وضعیت سفارش قابل پرداخت نیست.",409);
    const txid=uuid(), idem="order:"+order.id;
    try {
      await env.DB.batch([
        env.DB.prepare("UPDATE wallet_accounts SET balance_toman=balance_toman-?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=? AND balance_toman>=?").bind(order.amount_toman,user.id,order.amount_toman),
        env.DB.prepare("INSERT INTO wallet_transactions(id,user_id,amount_toman,kind,status,reference_type,reference_id,idempotency_key,note) SELECT ?,?,?,'purchase','posted','order',?,?, 'پرداخت سفارش' WHERE changes()=1").bind(txid,user.id,-order.amount_toman,order.id,idem),
        env.DB.prepare("UPDATE orders SET status='paid',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status='pending' AND EXISTS(SELECT 1 FROM wallet_transactions WHERE idempotency_key=? AND status='posted')").bind(order.id,idem),
        env.DB.prepare("INSERT INTO user_subscriptions(user_id,tier,status,starts_at,expires_at,last_order_id) SELECT ?,?,'active',strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now','+30 days'),? WHERE EXISTS(SELECT 1 FROM orders WHERE id=? AND status='paid') ON CONFLICT(user_id) DO UPDATE SET tier=excluded.tier,status='active',starts_at=excluded.starts_at,expires_at=excluded.expires_at,last_order_id=excluded.last_order_id,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(user.id,order.tier,order.id,order.id),
      ]);
    } catch { return err("پرداخت انجام نشد؛ موجودی یا وضعیت سفارش را بررسی کنید.",409); }
    const updated=await env.DB.prepare("SELECT status FROM orders WHERE id=?").bind(order.id).first<{status:string}>();
    if(updated?.status!=="paid") return err("موجودی کیف پول کافی نیست.",409);
    await audit(env,user.id,"order.paid","order",order.id,{amount_toman:order.amount_toman});
    return json({ok:true,status:"paid"});
  }

  if (path === "/api/notifications" && request.method === "GET") {
    const r=await env.DB.prepare("SELECT id,title,body,kind,read_at,created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(user.id).all();
    return json({notifications:r.results});
  }
  const readMatch=path.match(/^\/api\/notifications\/([a-f0-9-]+)\/read$/i);
  if(readMatch && request.method==="POST"){
    await env.DB.prepare("UPDATE notifications SET read_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND user_id=?").bind(readMatch[1],user.id).run();
    return json({ok:true});
  }

  if(path==="/api/support" && request.method==="GET"){
    const r=await env.DB.prepare("SELECT id,subject,status,priority,created_at,updated_at FROM support_tickets WHERE user_id=? ORDER BY updated_at DESC LIMIT 30").bind(user.id).all();
    return json({tickets:r.results});
  }
  if(path==="/api/support" && request.method==="POST"){
    const b=await bodyJson(request); if(!b) return err("درخواست نامعتبر است.");
    const subject=textField(b.subject,120), message=textField(b.message,4000);
    if(subject.length<4 || message.length<2) return err("عنوان و متن پیام پشتیبانی لازم است.");
    const id=uuid();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO support_tickets(id,user_id,subject) VALUES (?,?,?)").bind(id,user.id,subject),
      env.DB.prepare("INSERT INTO support_messages(id,ticket_id,sender_user_id,body) VALUES (?,?,?,?)").bind(uuid(),id,user.id,message),
    ]);
    await audit(env,user.id,"support.created","ticket",id);
    const adminNotified = await notifyAdmin(env, "📩 پشتیبانی جدید | KingFazl\nکاربر: " + user.display_name + "\nشناسه: " + user.telegram_user_id + "\nموضوع: " + subject + "\nپیام: " + message + "\nتیکت: " + id, {inline_keyboard:[[{text:"↩️ پاسخ به کاربر",callback_data:"kf_support_reply:"+id}]]});
    return json({ok:true,admin_notified:adminNotified,ticket:{id,subject,status:"open"}},201);
  }
  const ticketMatch=path.match(/^\/api\/support\/([a-f0-9-]+)$/i);
  if(ticketMatch && request.method==="GET"){
    const ticket=await env.DB.prepare("SELECT id,subject,status,priority,created_at,updated_at FROM support_tickets WHERE id=? AND user_id=?").bind(ticketMatch[1],user.id).first();
    if(!ticket) return err("درخواست پشتیبانی پیدا نشد.",404);
    const msgs=await env.DB.prepare("SELECT m.id,m.body,m.created_at,u.display_name,u.role FROM support_messages m JOIN users u ON u.id=m.sender_user_id WHERE m.ticket_id=? ORDER BY m.created_at ASC LIMIT 100").bind(ticketMatch[1]).all();
    return json({ticket,messages:msgs.results});
  }
  if(ticketMatch && request.method==="POST"){
    const b=await bodyJson(request); if(!b) return err("درخواست نامعتبر است.");
    const message=textField(b.message,4000); if(message.length<2) return err("متن پیام لازم است.");
    const exists=await env.DB.prepare("SELECT id FROM support_tickets WHERE id=? AND user_id=? AND status<>'closed'").bind(ticketMatch[1],user.id).first();
    if(!exists) return err("درخواست پشتیبانی پیدا نشد یا بسته شده است.",404);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO support_messages(id,ticket_id,sender_user_id,body) VALUES (?,?,?,?)").bind(uuid(),ticketMatch[1],user.id,message),
      env.DB.prepare("UPDATE support_tickets SET status='waiting_support',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(ticketMatch[1]),
    ]);
    const adminNotified = await notifyAdmin(env, "📩 پیام جدید پشتیبانی | KingFazl\nکاربر: " + user.display_name + "\nشناسه: " + user.telegram_user_id + "\nپیام: " + message + "\nتیکت: " + ticketMatch[1], {inline_keyboard:[[{text:"↩️ پاسخ به کاربر",callback_data:"kf_support_reply:"+ticketMatch[1]}]]});
    return json({ok:true,admin_notified:adminNotified},201);
  }

  if(path.startsWith("/api/admin")){
    if(!(await admin(user))) return err("دسترسی مدیر لازم است.",403);
    if(path==="/api/admin/overview" && request.method==="GET"){
      const [users,projects,topups,orders,builds,wallet]=await Promise.all([
        env.DB.prepare("SELECT COUNT(*) n FROM users WHERE status='active'").first(),
        env.DB.prepare("SELECT COUNT(*) n FROM projects WHERE status<>'archived'").first(),
        env.DB.prepare("SELECT COUNT(*) n FROM topup_requests WHERE status IN ('submitted','under_review')").first(),
        env.DB.prepare("SELECT COUNT(*) n FROM orders WHERE status='pending'").first(),
        env.DB.prepare("SELECT COUNT(*) n FROM build_jobs WHERE status IN ('queued','running')").first(),
        env.DB.prepare("SELECT COALESCE(SUM(balance_toman),0) n FROM wallet_accounts").first(),
      ]);
      return json({users,projects,topups,orders,builds,wallet});
    }
    if(path==="/api/admin/users" && request.method==="GET"){
      const q=textField(url.searchParams.get("q"),80);
      const r=await env.DB.prepare("SELECT id,telegram_user_id,telegram_username,display_name,role,status,created_at FROM users WHERE (?='' OR display_name LIKE '%'||?||'%' OR telegram_user_id LIKE '%'||?||'%') ORDER BY created_at DESC LIMIT 100").bind(q,q,q).all();
      return json({users:r.results});
    }

    const adminReceipt = path.match(/^\/api\/admin\/topups\/([a-f0-9-]+)\/receipt$/i);
    if (adminReceipt && request.method === "GET") {
      const topup = await env.DB.prepare("SELECT receipt_object_key,receipt_blob,receipt_content_type FROM topup_requests WHERE id=?").bind(adminReceipt[1]).first<{receipt_object_key:string|null;receipt_blob:ArrayBuffer|null;receipt_content_type:string|null}>();
      if (!topup?.receipt_object_key) return err("رسیدی برای این درخواست ثبت نشده است.",404);
      if (topup.receipt_blob) return new Response(topup.receipt_blob,{headers:{"content-type":topup.receipt_content_type || "application/octet-stream","content-disposition":"inline","cache-control":"no-store","x-content-type-options":"nosniff"}});
      if (!env.ASSETS) return err("فایل رسید پیدا نشد.",404);
      const object = await env.ASSETS.get(topup.receipt_object_key);
      if (!object) return err("فایل رسید پیدا نشد.",404);
      return new Response(object.body,{headers:{"content-type":object.httpMetadata?.contentType || "application/octet-stream","content-disposition":"inline","cache-control":"no-store","x-content-type-options":"nosniff"}});
    }

    if(path==="/api/admin/topups" && request.method==="GET"){
      const r=await env.DB.prepare("SELECT t.id,t.user_id,u.display_name,u.telegram_user_id,t.amount_toman,t.status,t.receipt_object_key,t.submitted_at FROM topup_requests t JOIN users u ON u.id=t.user_id ORDER BY t.submitted_at DESC LIMIT 100").all();
      return json({requests:r.results});
    }
    const review=path.match(/^\/api\/admin\/topups\/([a-f0-9-]+)\/review$/i);
    if(review && request.method==="POST"){
      const b=await bodyJson(request); if(!b) return err("درخواست نامعتبر است.");
      const decision=textField(b.decision,10), note=textField(b.note,500);
      if(!["approve","reject"].includes(decision) || b.payment_verified!==true) return err("برای بررسی، تصمیم معتبر و تأیید مستقل واریز الزامی است.");
      if(decision==="approve"){
        const receipt=await env.DB.prepare("SELECT receipt_object_key FROM topup_requests WHERE id=?").bind(review[1]).first<{receipt_object_key:string|null}>();
        if(!receipt?.receipt_object_key) return err("قبل از تأیید، رسید پرداخت باید ثبت شده باشد.",409);
      }
      const result=await applyTopupDecision(env,user.id,review[1],decision as "approve"|"reject",note);
      if(!result.ok) return err(result.error,result.status);
      return json({ok:true,status:result.status});
    }
    if(path==="/api/admin/settings" && request.method==="GET"){
      const r=await env.DB.prepare("SELECT key,value_json,updated_at FROM app_settings ORDER BY key").all();
      return json({settings:r.results});
    }
    if(path==="/api/admin/settings" && request.method==="PATCH"){
      const b=await bodyJson(request); if(!b) return err("درخواست نامعتبر است.");
      const key=textField(b.key,60), value=b.value;
      const allowed=["platform","pricing","payment","ai","limits"];
      if(!allowed.includes(key) || value===undefined) return err("تنظیم معتبر نیست.");
      const encoded=JSON.stringify(value);
      if(encoded.length>10000) return err("حجم تنظیم بیش از حد است.");
      await env.DB.prepare("INSERT INTO app_settings(key,value_json,updated_by,updated_at) VALUES (?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_by=excluded.updated_by,updated_at=excluded.updated_at").bind(key,encoded,user.id).run();
      await audit(env,user.id,"settings.updated","setting",key);
      return json({ok:true});
    }
    if(path==="/api/admin/projects" && request.method==="GET"){
      const r=await env.DB.prepare("SELECT p.id,p.title,p.project_type,p.tier,p.status,p.created_at,u.display_name,u.telegram_user_id FROM projects p JOIN users u ON u.id=p.user_id ORDER BY p.created_at DESC LIMIT 100").all();
      return json({projects:r.results});
    }

    if(path==="/api/admin/bots" && request.method==="GET"){
      const r=await env.DB.prepare("SELECT b.id,b.title,b.bot_username,b.status,b.expires_at,b.created_at,b.message_count,u.display_name,u.telegram_user_id FROM user_bots b JOIN users u ON u.id=b.user_id ORDER BY b.created_at DESC LIMIT 100").all();
      return json({bots:r.results});
    }
    const adminBot=path.match(/^\/api\/admin\/bots\/([a-f0-9-]+)$/i);
    if(adminBot && request.method==="DELETE"){
      const bot=await env.DB.prepare("SELECT id,token_cipher,token_iv FROM user_bots WHERE id=?").bind(adminBot[1]).first<any>();
      if(!bot) return err("ربات پیدا نشد.",404);
      try {
        const token=await decryptBotToken(bot.token_cipher,bot.token_iv,env);
        const stopped=await fetch("https://api.telegram.org/bot"+token+"/deleteWebhook",{method:"POST"});
        if(!stopped.ok) return err("قطع اتصال ربات در تلگرام ناموفق بود؛ حذف انجام نشد.",502);
      } catch { return err("قطع اتصال ربات ناموفق بود؛ حذف انجام نشد.",502); }
      await env.DB.prepare("DELETE FROM user_bots WHERE id=?").bind(bot.id).run();
      await audit(env,user.id,"telegram_bot.admin_deleted","telegram_bot",bot.id);
      return json({ok:true});
    }

    const adminProject=path.match(/^\/api\/admin\/projects\/([a-f0-9-]+)$/i);
    if(adminProject && request.method==="PATCH"){
      const b=await bodyJson(request); if(!b) return err("درخواست نامعتبر است.");
      const status=textField(b.status,20);
      if(!["paused","draft","archived"].includes(status)) return err("وضعیت پروژه معتبر نیست.");
      const current=await env.DB.prepare("SELECT status FROM projects WHERE id=?").bind(adminProject[1]).first<{status:string}>();
      if(!current || current.status==="building" || current.status==="archived") return err("پروژه پیدا نشد یا قابل تغییر نیست.",409);
      if(status==="draft" && current.status!=="paused") return err("فقط پروژه متوقف‌شده قابل ادامه است.",409);
      await env.DB.prepare("UPDATE projects SET status=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(status,adminProject[1]).run();
      if(status==="paused" || status==="archived"){
        await env.DB.prepare("UPDATE project_artifacts SET expires_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE project_id=?").bind(adminProject[1]).run();
        await env.DB.prepare("UPDATE projects SET preview_url=NULL,preview_expires_at=NULL WHERE id=?").bind(adminProject[1]).run();
      }
      await audit(env,user.id,"admin.project."+status,"project",adminProject[1]);
      return json({ok:true,status});
    }

    if(path==="/api/admin/support" && request.method==="GET"){
      const r=await env.DB.prepare("SELECT t.id,t.subject,t.status,t.priority,t.created_at,t.updated_at,u.id AS user_id,u.display_name,u.telegram_user_id,(SELECT body FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) AS last_message FROM support_tickets t JOIN users u ON u.id=t.user_id ORDER BY t.updated_at DESC LIMIT 100").all();
      return json({tickets:r.results});
    }
    const adminTicket=path.match(/^\/api\/admin\/support\/([a-f0-9-]+)$/i);
    if(adminTicket && request.method==="POST"){
      const b=await bodyJson(request); if(!b) return err("درخواست نامعتبر است.");
      const message=textField(b.message,4000), status=textField(b.status,30);
      if(message.length<2 || !["waiting_user","closed","waiting_support"].includes(status)) return err("متن یا وضعیت درخواست معتبر نیست.");
      const ticket=await env.DB.prepare("SELECT id,user_id FROM support_tickets WHERE id=?").bind(adminTicket[1]).first<{id:string;user_id:string}>();
      if(!ticket) return err("درخواست پشتیبانی پیدا نشد.",404);
      await env.DB.batch([
        env.DB.prepare("INSERT INTO support_messages(id,ticket_id,sender_user_id,body) VALUES (?,?,?,?)").bind(uuid(),ticket.id,user.id,message),
        env.DB.prepare("UPDATE support_tickets SET status=?,assigned_to=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(status,user.id,ticket.id),
        env.DB.prepare("INSERT INTO notifications(id,user_id,title,body,kind) VALUES (?,?,?,?,?)").bind(uuid(),ticket.user_id,"پاسخ پشتیبانی",message.slice(0,300),"support")
      ]);
      await audit(env,user.id,"support.replied","ticket",ticket.id,{status});
      const recipient = await env.DB.prepare("SELECT telegram_user_id FROM users WHERE id=?").bind(ticket.user_id).first<{telegram_user_id:string}>();
      const telegramDelivered = recipient ? await sendTelegramText(env, recipient.telegram_user_id, "پاسخ پشتیبانی KingFazl:\n" + message) : false;
      return json({ok:true,telegram_delivered:telegramDelivered});
    }
    const userStatus=path.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
    if(userStatus && request.method==="POST"){
      const b=await bodyJson(request); if(!b) return err("درخواست نامعتبر است.");
      const status=textField(b.status,20);
      if(!["active","suspended"].includes(status) || userStatus[1]===user.id) return err("تغییر وضعیت مجاز نیست.");
      const target=await env.DB.prepare("SELECT id,role FROM users WHERE id=?").bind(userStatus[1]).first<{id:string;role:string}>();
      if(!target || target.role==="admin") return err("حساب کاربری پیدا نشد یا قابل تغییر نیست.",404);
      await env.DB.prepare("UPDATE users SET status=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(status,target.id).run();
      await audit(env,user.id,"user."+status,"user",target.id);
      return json({ok:true});
    }

    if(path==="/api/admin/audit" && request.method==="GET"){
      const r=await env.DB.prepare("SELECT a.id,a.action,a.entity_type,a.entity_id,a.metadata_json,a.created_at,u.display_name FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id ORDER BY a.created_at DESC LIMIT 100").all();
      return json({events:r.results});
    }
    return err("مسیر مدیریتی پیدا نشد.",404);
  }
  return err("مسیر پیدا نشد.",404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const response=await handle(request,env), h=corsHeaders(request,env), merged=new Headers(response.headers);
      h.forEach((v,k)=>merged.set(k,v));
      return new Response(response.body,{status:response.status,statusText:response.statusText,headers:merged});
    } catch {
      return json({error:"خطای داخلی سرویس. جزئیات محرمانه نمایش داده نمی‌شود."},500,corsHeaders(request,env));
    }
  },
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil((async () => {
      const expiredBots = await env.DB.prepare("SELECT id,token_cipher,token_iv FROM user_bots WHERE status='active' AND expires_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now') LIMIT 50").all<any>();
      for (const bot of expiredBots.results || []) {
        try {
          const token = await decryptBotToken(bot.token_cipher,bot.token_iv,env);
          await fetch("https://api.telegram.org/bot"+token+"/deleteWebhook",{method:"POST"});
        } catch {}
      }
      await env.DB.batch([
        env.DB.prepare("DELETE FROM project_artifacts WHERE expires_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now')"),
        env.DB.prepare("UPDATE projects SET status='draft',source_ref=NULL,preview_url=NULL,preview_expires_at=NULL,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE status='preview' AND preview_expires_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now')"),
        env.DB.prepare("UPDATE user_subscriptions SET status='expired',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE status='active' AND expires_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now')"),
        env.DB.prepare("UPDATE user_bots SET status='expired' WHERE status='active' AND expires_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now')")
      ]);
    })());
  },
};
