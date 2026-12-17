"use client";

import { useMemo, useState } from "react";
import { Bell, CalendarClock, CheckCircle2, ChevronDown, CircleHelp, FileUp, History, LayoutDashboard, MessageSquare, Paperclip, Pause, Play, Plus, Search, Send, Settings2, ShieldCheck, Trash2, Users, X } from "lucide-react";

type Log = { id: number; recipient: string; preview: string; status: "ارسال‌شده" | "پیش‌نویس"; time: string };

export default function Home() {
  const [recipient, setRecipient] = useState("");
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [connection, setConnection] = useState("");
  const [schedule, setSchedule] = useState("");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const [logs, setLogs] = useState<Log[]>([]);
  const [tab, setTab] = useState("داشبورد");

  const visibleLogs = useMemo(() => logs.filter(x => (x.recipient + x.preview).includes(query)), [logs, query]);
  const clear = () => { setRecipient(""); setMessage(""); setFile(null); setSchedule(""); };

  async function sendNow() {
    setNotice("");
    if (!recipient.trim() || (!message.trim() && !file) || !connection) {
      setNotice("شناسه گفت‌وگو، متن یا فایل پیام و حساب کاری مجاز را مشخص کن.");
      return;
    }
    setBusy(true);
    try {
      let response: Response;
      if (file) {
        const payload = new FormData();
        payload.set("chatId", recipient.trim());
        payload.set("businessConnectionId", connection);
        payload.set("caption", message.trim());
        payload.set("file", file);
        response = await fetch("/api/send-file", { method: "POST", body: payload });
      } else {
        response = await fetch("/api/send", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chatId: recipient.trim(), text: message.trim(), businessConnectionId: connection })
        });
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "ارسال انجام نشد.");
      setLogs(old => [{ id: Date.now(), recipient, preview: file ? file.name : message.slice(0, 72), status: "ارسال‌شده", time: new Date().toLocaleString("fa-IR") }, ...old]);
      setNotice("پیام با موفقیت به تلگرام تحویل داده شد.");
      clear();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "خطای نامشخص");
    } finally { setBusy(false); }
  }

  function saveDraft() {
    if (!recipient.trim() || !message.trim()) { setNotice("برای ذخیره پیش‌نویس، شناسه و متن را وارد کن."); return; }
    setLogs(old => [{ id: Date.now(), recipient, preview: message.slice(0,72), status: "پیش‌نویس", time: new Date().toLocaleString("fa-IR") }, ...old]);
    setNotice("پیش‌نویس در همین مرورگر ثبت شد.");
    clear();
  }

  const nav = [
    { label: "داشبورد", icon: LayoutDashboard },
    { label: "ارسال پیام", icon: Send },
    { label: "گزارش‌ها", icon: History },
    { label: "حساب‌های کاری", icon: Users },
    { label: "تنظیمات", icon: Settings2 }
  ];

  return <main className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">K</div><div><b>KingFazl</b><small>COMMUNICATION CENTER</small></div></div>
      <div className="workspace"><span className="online-dot"/> فضای کاری شرکت <ChevronDown size={15}/></div>
      <div className="nav-caption">فضای مدیریت</div>
      {nav.map(item => <button key={item.label} className={tab === item.label ? "nav-item active" : "nav-item"} onClick={() => setTab(item.label)}><item.icon size={18}/>{item.label}</button>)}
      <div className="side-bottom"><div className="secure"><ShieldCheck size={18}/><div><b>اتصال امن</b><small>توکن فقط روی سرور نگهداری می‌شود</small></div></div><div className="profile"><div className="avatar">KF</div><div><b>مدیر سیستم</b><small>حساب سازمانی</small></div><ChevronDown size={16}/></div></div>
    </aside>
    <section className="main">
      <header className="topbar"><div><div className="crumb">فضای کاری <span>/</span> {tab}</div><h1>{tab === "داشبورد" ? "مرکز ارتباطات" : tab}</h1></div><div className="top-actions"><button className="logout-btn" onClick={async()=>{await fetch("/api/auth",{method:"DELETE"});window.location.href="/login";}}>خروج</button><span className="date">{new Date().toLocaleDateString("fa-IR", { dateStyle: "long" })}</span><button className="icon-btn" aria-label="اعلان‌ها"><Bell size={18}/></button><div className="avatar">KF</div></div></header>
      <div className="content">
        {tab === "داشبورد" || tab === "ارسال پیام" ? <>
          <div className="welcome"><div><h2>سلام، خوش اومدی 👋</h2><p>پیام‌های کاری مجاز تلگرام را از یک پنل مدیریت کن.</p></div><div className="live-pill"><span className="online-dot"/> پنل آماده ثبت پیام</div></div>
          <div className="stats">
            <div className="stat"><div className="stat-icon purple"><MessageSquare size={19}/></div><div><small>پیام‌های ثبت‌شده در این نشست</small><strong>{logs.length.toLocaleString("fa-IR")}</strong></div></div>
            <div className="stat"><div className="stat-icon green"><CheckCircle2 size={19}/></div><div><small>ارسال موفق این نشست</small><strong>{logs.filter(x=>x.status==="ارسال‌شده").length.toLocaleString("fa-IR")}</strong></div></div>
            <div className="stat"><div className="stat-icon amber"><CalendarClock size={19}/></div><div><small>پیام‌های زمان‌بندی‌شده</small><strong>۰</strong></div></div>
          </div>
          <div className="columns">
            <section className="panel compose">
              <div className="panel-head"><div><h3>ارسال پیام جدید</h3><p>پیام را برای یک گفت‌وگوی مجاز آماده کن.</p></div><span className="tag"><ShieldCheck size={14}/> ارسال رسمی تلگرام</span></div>
              <label>حساب کاری فرستنده</label>
              <select value={connection} onChange={e=>setConnection(e.target.value)}><option value="">انتخاب اتصال کاری مجاز</option>{(process.env.NEXT_PUBLIC_BUSINESS_CONNECTIONS || "").split(",").filter(Boolean).map((id,i)=><option key={id} value={id}>حساب کاری {i+1}</option>)}</select>
              <div className="field-note">اتصال‌ها باید قبلاً توسط مالک حساب در Telegram Business مجاز شده باشند.</div>
              <label>شناسه عددی گفت‌وگو</label>
              <input value={recipient} onChange={e=>setRecipient(e.target.value)} placeholder="مثلاً 123456789" inputMode="numeric"/>
              <div className="field-note">شناسه فقط برای همین ارسال استفاده می‌شود و به دفترچه مخاطبان اضافه نمی‌شود.</div>
              <div className="label-row"><label>متن پیام</label><span>{message.length.toLocaleString("fa-IR")} / ۴۰۹۶</span></div>
              <textarea value={message} maxLength={4096} onChange={e=>setMessage(e.target.value)} placeholder="متن پیام خود را اینجا بنویس..." rows={6}/>
              <div className="attach-row"><label className="attach"><Paperclip size={16}/> پیوست فایل <small>{file ? file.name : "انتخاب فایل"}</small><input type="file" hidden onChange={e=>setFile(e.target.files?.[0] ?? null)} accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip"/></label><span>حداکثر حجم فایل: ۲۰ مگابایت</span></div>
              <div className="schedule-box"><div className="schedule-title"><CalendarClock size={17}/><div><b>زمان‌بندی ارسال</b><small>در نسخه فعلی ارسال فوری و ذخیره پیش‌نویس فعال است.</small></div></div><input type="datetime-local" value={schedule} onChange={e=>setSchedule(e.target.value)} disabled/><span className="soon">به‌زودی</span></div>
              {notice && <div className={notice.includes("موفقیت") || notice.includes("پیش‌نویس") ? "notice success" : "notice"}>{notice}</div>}
              <div className="form-actions"><button className="secondary-btn" onClick={saveDraft}>ذخیره پیش‌نویس</button><button className="primary-btn" onClick={sendNow} disabled={busy || paused}>{busy ? "در حال ارسال..." : <><Send size={17}/> ارسال پیام</>}</button></div>
            </section>
            <section className="panel side-panel">
              <div className="panel-head"><div><h3>وضعیت سرویس</h3><p>وضعیت اتصال و کنترل ارسال</p></div><span className="status-dot"/></div>
              <div className="service-row"><div className="service-icon"><ShieldCheck size={18}/></div><div><b>درگاه تلگرام</b><small>آماده پس از تنظیم توکن سرور</small></div><span className="state pending">نیازمند تنظیم</span></div>
              <div className="service-row"><div className="service-icon"><Users size={18}/></div><div><b>حساب‌های کاری</b><small>اتصال دستی توسط مالک حساب</small></div><span className="state pending">در انتظار</span></div>
              <div className="limit-card"><div className="limit-head"><b>کنترل ارسال</b><span>محافظت فعال</span></div><div className="progress"><i/></div><p>هر ارسال به‌صورت دستی انجام می‌شود. محدودیت‌های رسمی تلگرام همچنان برقرار است.</p></div>
              <button className={paused ? "resume-btn" : "pause-btn"} onClick={()=>setPaused(!paused)}>{paused ? <Play size={16}/> : <Pause size={16}/>} {paused ? "فعال‌کردن ارسال" : "توقف ارسال از پنل"}</button>
              <div className="help"><CircleHelp size={17}/><span>برای ارسال از طرف حساب کاری، ربات باید در تنظیمات Telegram Business به آن حساب متصل و مجاز شده باشد.</span></div>
            </section>
          </div>
          <section className="panel history-panel"><div className="panel-head"><div><h3>فعالیت‌های اخیر</h3><p>رویدادهای همین نشست مرورگر</p></div><div className="searchbox"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="جست‌وجو در فعالیت‌ها"/></div></div>
            {visibleLogs.length ? <div className="log-list">{visibleLogs.map(log=><div className="log-row" key={log.id}><div className="log-icon"><MessageSquare size={17}/></div><div className="log-copy"><b>{log.recipient}</b><small>{log.preview}</small></div><span className={log.status==="ارسال‌شده"?"state done":"state draft"}>{log.status}</span><time>{log.time}</time><button className="delete-btn" onClick={()=>setLogs(old=>old.filter(x=>x.id!==log.id))} aria-label="حذف"><Trash2 size={16}/></button></div>)}</div> : <div className="empty"><div className="empty-icon"><History size={22}/></div><b>هنوز فعالیتی ثبت نشده</b><span>بعد از ارسال یا ذخیره پیش‌نویس، سوابق این نشست اینجا نمایش داده می‌شود.</span></div>}
          </section>
        </> : <section className="panel placeholder"><div className="empty-icon"><Settings2 size={24}/></div><h3>{tab}</h3><p>این بخش در مرحله بعدی توسعه تکمیل می‌شود.</p><button className="secondary-btn" onClick={()=>setTab("داشبورد")}>بازگشت به داشبورد</button></section>}
        <footer>KingFazl © {new Date().getFullYear()} <span>ساخته‌شده برای مدیریت ارتباطات سازمانی</span></footer>
      </div>
    </section>
  </main>;
}