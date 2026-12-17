import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "kingfazl_session";

export function createSession(secret: string) {
  const payload = `${Date.now()}`;
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${signature}`;
}

export function verifySession(value: string | undefined, secret: string) {
  if (!value || !secret) return false;
  const [payload, signature] = value.split(".");
  if (!payload || !signature || !/^\d+$/.test(payload)) return false;
  const age = Date.now() - Number(payload);
  if (age < 0 || age > 1000 * 60 * 60 * 12) return false;
  const expected = createHmac("sha256", secret).update(payload).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}