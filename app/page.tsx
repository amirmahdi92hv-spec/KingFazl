"use client";

import { useEffect, useMemo, useState } from "react";
import { Bell, CheckCircle2, History, LayoutDashboard, MessageSquare, Search, Send, Settings2, ShieldCheck, Trash2, Users } from "lucide-react";

type Log = { id: number; recipient: string; preview: string; status: "آماده ارسال" | "پیش‌نویس"; time: string };

export default function Home() {
  const [recipient, setRecipient] = useState("");
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [logs, setLogs] = useState<Log[]>([]);
  const [tab, setTab] = useState("داشبورد");
  const [displayName, setDisplayName] = useState("");
  const [nameDraft, setNameDraft] = useState("");
  const [entered, setEntered] = useState(false);
  useEffect(() => { const saved = window.localStorage.getItem("kingfazl_display_name"); if (saved) { setDisplayName(saved); setNameDraft(saved); setEntered(true); } }, []);
  function enterWorkspace(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const name = nameDraft.trim().slice(0, 40); if (!name) return; window.localStorage.setItem("kingfazl_display_name", name); setDisplayName(name); setEntered(true); }

  const visibleLogs = useMemo(() => logs.filter(x => (x.recipient + x.preview).includes(query)), [logs, query]);
  const nav = [
    { label: "داشبورد", icon: LayoutDashboard },
    { label: "ارسال پیام", icon: Send },
    { label: "گزارش‌ها", icon: History },
    { label: "مخاطب جدید", icon: Users },
    { label: "تنظیمات", icon: Settings2 }
  ];

  function prepareMessage() {
    const username = recipient.trim().replace(/^@/, "");
    if (!/^[A-Za-z0-9_]{5,32}$/.test(username)) {
      setNotice("نام کاربری معتبر تلگرام را وارد کن؛ مثل username یا @username.");
      return;
    }
    if (!message.trim()) {
      setNotice("متن پیام را وارد کن.");
      return;
    }
    const url = "https://t.me/" + username + "?text=" + encodeURIComponent(message.trim());
    window.open(url, "_blank", "noopener,noreferrer");
    setLogs(old => [{ id: Date.now(), recipient: "@" + username, preview: message.trim().slice(0, 72), status: "آماده ارسال", time: new Date().toLocaleString("fa-IR") }, ...old]);
    setNotice("گفت‌وگوی تلگرام باز شد؛ پیام را آنجا بررسی و خودت ارسال کن.");
  }

  function saveDraft() {
    if (!recipient.trim() || !message.trim()) { setNotice("نام کاربری و متن پیام را وارد کن."); return; }
    setLogs(old => [{ id: Date.now(), recipient: recipient.trim(), preview: message.trim().slice(0, 72), status: "پیش‌نویس", time: new Date().toLocaleString("fa-IR") }, ...old]);
    setNotice("پیش‌نویس فقط در همین نشست مرورگر ثبت شد.");
  }

  if (!entered) return <main className="name-entry-shell"><form className="name-entry-card" onSubmit={enterWorkspace}><div className="sender-logo">KF</div><div className="sender-kicker">KINGFAZL COMMUNICATIONS</div><h1>ورود به فضای کاری</h1><p>برای ورود کاربران عادی فقط نام نمایشی لازم است.</p><label htmlFor="display-name">نام شما</label><input id="display-name" value={nameDraft} onChange={e=>setNameDraft(e.target.value)} maxLength={40} placeholder="نام خود را وارد کنید" autoComplete="name" required/><button className="primary-btn" type="submit">ورود به پنل</button><a className="admin-entry-link" href="/login">ورود مدیر سیستم</a><div className="entry-note">اطلاعات ورود تلگرام از کاربران عادی دریافت نمی‌شود.</div></form></main>;
  return <main className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">K</div><div><b>KingFazl</b><small>COMMUNICATION CENTER</small></div></div>
      <div className="workspace"><span className="online-dot"/> فضای کاری شخصی</div>
      <div className="nav-caption">فضای مدیریت</div>\n      <a className="nav-item" href="/brain"><MessageSquare size={18}/> مغز هوشمند KingFazl</a>
      {nav.map(item => <button key={item.label} className={tab === item.label ? "nav-item active" : "nav-item"} onClick={() => setTab(item.label)}><item.icon size={18}/>{item.label}</button>)}
      <div className="side-bottom"><div className="secure"><ShieldCheck size={18}/><div><b>ارسال با تأیید شما</b><small>هیچ رمز یا کد ورود تلگرام ذخیره نمی‌شود</small></div></div><div className="profile"><div className="avatar">KF</div><div><b>{displayName || "کاربر"}</b><small>حساب کاربری</small></div></div></div>
    </aside>
    <section className="main">
      <header className="topbar"><div><div className="crumb">فضای کاری <span>/</span> {tab}</div><h1>مرکز ارتباطات</h1></div><div className="top-actions"><button className="logout-btn" onClick={()=>{window.localStorage.removeItem("kingfazl_display_name");setEntered(false);setDisplayName("");setNameDraft("");}}>خروج</button><span className="date">{new Date().toLocaleDateString("fa-IR",{dateStyle:"long"})}</span><button className="icon-btn" aria-label="اعلان‌ها"><Bell size={18}/></button><div className="avatar">KF</div></div></header>
      <div className="content">
        <div className="welcome"><div><h2>سلام، {displayName} 👋</h2><p>پیام را آماده کن و برای ارسال نهایی داخل تلگرام بازش کن.</p><div className="sender-identity"><span className="sender-mini-logo">KF</span><span>ارسال‌کننده: <b>KingFazlSender1</b></span></div></div><div className="live-pill"><span className="online-dot"/> آماده‌سازی پیام</div></div>
        <div className="stats">
          <div className="stat"><div className="stat-icon purple"><MessageSquare size={19}/></div><div><small>پیام‌های آماده‌شده</small><strong>{logs.length.toLocaleString("fa-IR")}</strong></div></div>
          <div className="stat"><div className="stat-icon green"><CheckCircle2 size={19}/></div><div><small>ارسال‌های تأییدشده</small><strong>۰</strong></div></div>
          <div className="stat"><div className="stat-icon amber"><ShieldCheck size={19}/></div><div><small>روش ارسال</small><strong>دستی</strong></div></div>
        </div>
        <div className="columns">
          <section className="panel compose">
            <div className="panel-head"><div><h3>آماده‌سازی پیام</h3><p>ارسال نهایی فقط با تأیید مستقیم شما در تلگرام انجام می‌شود.</p></div><span className="tag"><ShieldCheck size={14}/> KingFazlSender1</span></div>
            <label>نام کاربری گیرنده</label>
            <input value={recipient} onChange={e=>setRecipient(e.target.value)} placeholder="مثلاً @username" autoComplete="off"/>
            <div className="field-note">برای باز کردن گفت‌وگو، نام کاربری عمومی تلگرام لازم است؛ شماره یا شناسه عددی به‌تنهایی لینک مستقیم نمی‌سازد.</div>
            <div className="label-row"><label>متن پیام</label><span>{message.length.toLocaleString("fa-IR")} / ۴۰۹۶</span></div>
            <textarea value={message} maxLength={4096} onChange={e=>setMessage(e.target.value)} placeholder="متن پیام خود را اینجا بنویس..." rows={7}/>
            {notice && <div className={notice.includes("باز شد") || notice.includes("ثبت شد") ? "notice success" : "notice"}>{notice}</div>}
            <div className="form-actions"><button className="secondary-btn" onClick={saveDraft}>ذخیره پیش‌نویس</button><button className="primary-btn" onClick={prepareMessage}><Send size={17}/> بازکردن تلگرام و بررسی پیام</button></div>
            <div className="field-note">این پنل پیام را خودکار ارسال نمی‌کند، به حساب تلگرام وارد نمی‌شود و کد ورود یا نشست حساب را دریافت نمی‌کند.</div>
          </section>
          <section className="panel side-panel">
            <div className="panel-head"><div><h3>وضعیت سرویس</h3><p>روش امن ارسال پیام</p></div><span className="status-dot"/></div>
            <div className="service-row"><div className="service-icon"><ShieldCheck size={18}/></div><div><b>حساب شخصی تلگرام</b><small>بازکردن گفت‌وگو با لینک رسمی</small></div><span className="state done">فعال</span></div>
            <div className="service-row"><div className="service-icon"><Users size={18}/></div><div><b>تأیید نهایی</b><small>ارسال توسط خود کاربر در تلگرام</small></div><span className="state done">دستی</span></div>
            <div className="limit-card"><div className="limit-head"><b>حریم خصوصی</b><span>محافظت فعال</span></div><div className="progress"><i/></div><p>رمز عبور، کد ورود، شماره تلفن و نشست تلگرام در این پنل ذخیره نمی‌شوند.</p></div>
            <div className="help"><ShieldCheck size={17}/><span>قبل از ارسال، گیرنده و متن پیام را داخل خود تلگرام بررسی کن.</span></div>
          </section>
        </div>
        <section className="panel history-panel"><div className="panel-head"><div><h3>فعالیت‌های اخیر</h3><p>پیام‌های آماده‌شده در همین نشست؛ نه گزارش ارسال قطعی</p></div><div className="searchbox"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="جست‌وجو در فعالیت‌ها"/></div></div>
          {visibleLogs.length ? <div className="log-list">{visibleLogs.map(log=><div className="log-row" key={log.id}><div className="log-icon"><MessageSquare size={17}/></div><div className="log-copy"><b>{log.recipient}</b><small>{log.preview}</small></div><span className={log.status==="آماده ارسال"?"state pending":"state draft"}>{log.status}</span><time>{log.time}</time><button className="delete-btn" onClick={()=>setLogs(old=>old.filter(x=>x.id!==log.id))} aria-label="حذف"><Trash2 size={16}/></button></div>)}</div> : <div className="empty"><div className="empty-icon"><History size={22}/></div><b>هنوز فعالیتی ثبت نشده</b><span>پیام‌های آماده‌شده اینجا نمایش داده می‌شوند.</span></div>}
        </section>
        <footer>KingFazl © {new Date().getFullYear()} <span>KingFazlSender1 · مدیریت ارتباطات</span></footer>
      </div>
    </section>
  </main>;
}