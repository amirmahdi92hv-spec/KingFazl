import { NextRequest, NextResponse } from "next/server";
const COOKIE = "kingfazl_session";
async function validSession(value: string | undefined, secret: string) {
  if (!value) return false;
  const [payload, signature] = value.split(".");
  if (!payload || !signature || !/^\d+$/.test(payload)) return false;
  const age = Date.now() - Number(payload);
  if (age < 0 || age > 1000 * 60 * 60 * 12) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  const expected = Array.from(new Uint8Array(signed), b => b.toString(16).padStart(2, "0")).join("");
  return signature.length === expected.length && signature === expected;
}
export async function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === "/") return NextResponse.next();
  const secret = process.env.SESSION_SECRET;
  const valid = secret && await validSession(request.cookies.get(COOKIE)?.value, secret);
  if (valid) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "ابتدا وارد پنل مدیریت شوید." }, { status: 401 });
  const url = new URL("/login", request.url);
  url.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}
export const config = { matcher: ["/((?!login|api/auth|api/telegram/webhook|api/notifications/next|_next/static|_next/image|favicon.ico).*)"] };