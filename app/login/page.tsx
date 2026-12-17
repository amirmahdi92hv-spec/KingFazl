"use client";

import { FormEvent, useState } from "react";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

export default function LoginPage() {
  const [password,setPassword]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const router=useRouter();
  const params=useSearchParams();
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response=await fetch("/api/auth",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||"ورود انجام نشد.");
      const next=params.get("next");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
      router.refresh();
    } catch(e) { setError(e instanceof Error?e.message:"خطای نامشخص"); }
    finally { setBusy(false); }
  }
  return <main className="login-shell"><form className="login-card" onSubmit={submit}><div className="login-logo"><LockKeyhole size={25}/></div><h1>ورود مدیر</h1><p>برای دسترسی به پنل KingFazl رمز عبور مدیر را وارد کن.</p><label htmlFor="password">رمز عبور</label><input id="password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="رمز عبور مدیر" required/><div className="login-security"><ShieldCheck size={16}/> نشست امن با اعتبار ۱۲ ساعته</div>{error&&<div className="notice">{error}</div>}<button className="primary-btn" disabled={busy||!password}>{busy?"در حال بررسی...":"ورود به پنل"}</button></form></main>;
}