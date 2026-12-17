import { Suspense } from "react";

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<main className="login-shell"><div className="login-card">در حال بارگذاری...</div></main>}>{children}</Suspense>;
}