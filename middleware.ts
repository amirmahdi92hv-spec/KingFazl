import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

export function middleware(request: NextRequest) {
  const secret = process.env.SESSION_SECRET;
  const valid = secret && verifySession(request.cookies.get(SESSION_COOKIE)?.value, secret);
  if (valid) return NextResponse.next();

  const path = request.nextUrl.pathname;
  if (path.startsWith("/api/")) {
    return NextResponse.json({ error: "ابتدا وارد پنل مدیریت شوید." }, { status: 401 });
  }
  const url = new URL("/login", request.url);
  url.searchParams.set("next", path);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!login|api/auth|_next/static|_next/image|favicon.ico).*)"]
};