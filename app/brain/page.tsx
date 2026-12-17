"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

type Message = { role: "user" | "assistant"; content: string };
type Task = { id: string; title: string; done: boolean; createdAt: string };

const STARTER: Message[] = [{
  role: "assistant",
  content: "من مغز هوشمند KingFazl هستم. می‌تونم فکر کنم، برنامه‌ریزی کنم، وظایف رو به مراحل کوچک تقسیم کنم و برای مهارت‌های آینده طرح بسازم. فعلاً برای فعال‌شدن پاسخ‌گویی باید موتور هوش مصنوعی متصل بشه."
}];

export default function BrainPage() {
  const [messages, setMessages] = useState<Message[]>(STARTER);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [draft, setDraft] = useState("");
  const [taskDraft, setTaskDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [providerReady, setProviderReady] = useState<boolean | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const savedMessages = localStorage.getItem("kf_brain_messages");
      const savedTasks = localStorage.getItem("kf_brain_tasks");
      if (savedMessages) setMessages(JSON.parse(savedMessages));
      if (savedTasks) setTasks(JSON.parse(savedTasks));
    } catch {}
  }, []);

  useEffect(() => {
    localStorage.setItem("kf_brain_messages", JSON.stringify(messages.slice(-40)));
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    localStorage.setItem("kf_brain_tasks", JSON.stringify(tasks));
  }, [tasks]);

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    const userMessage: Message = { role: "user", content: text };
    const next: Message[] = [...messages, userMessage].slice(-20);
    setMessages(old => [...old, userMessage]);
    setDraft("");
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/brain/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next })
      });
      const data = await response.json();
      if (!response.ok) {
        setProviderReady(false);
        throw new Error(data?.error || "خطا در اتصال به موتور هوش مصنوعی");
      }
      setProviderReady(true);
      setMessages(old => [...old, { role: "assistant", content: data.answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای ناشناخته");
    } finally {
      setBusy(false);
    }
  }

  function addTask(event: FormEvent) {
    event.preventDefault();
    const title = taskDraft.trim();
    if (!title) return;
    setTasks(old => [{ id: crypto.randomUUID(), title, done: false, createdAt: new Date().toISOString() }, ...old]);
    setTaskDraft("");
  }

  return <main className="brain-shell" dir="rtl">
    <header className="brain-top">
      <a href="/" className="brain-back">← بازگشت به KingFazl</a>
      <div className="brain-brand"><span className="brain-mark">KF</span><div><b>KingFazl Brain</b><small>INDEPENDENT AI CORE</small></div></div>
      <span className="brain-status"><i/> {providerReady ? "متصل" : "هسته آماده اتصال"}</span>
    </header>

    <section className="brain-intro">
      <div className="brain-orb">✳</div>
      <div><span className="brain-eyebrow">AI AGENT WORKSPACE</span><h1>مغز هوشمند کینگ‌فاضل</h1><p>هسته‌ای مستقل برای تفکر، برنامه‌ریزی، حافظه و مهارت‌های قابل‌گسترش.</p></div>
    </section>

    <div className="brain-grid">
      <section className="brain-panel brain-chat">
        <div className="brain-panel-head"><div><h2>گفت‌وگو با مغز</h2><p>دستورات و ایده‌هایت را اینجا تعریف کن.</p></div><span className="brain-chip">PERSIAN AI</span></div>
        <div className="brain-messages">
          {messages.map((message, index) => <div key={index} className={message.role === "user" ? "brain-message user" : "brain-message assistant"}><span>{message.role === "user" ? "شما" : "KF BRAIN"}</span><p>{message.content}</p></div>)}
          {busy && <div className="brain-thinking">در حال پردازش…</div>}
          <div ref={endRef}/>
        </div>
        {error && <div className="brain-error">{error}{error.includes("اتصال ارائه‌دهنده") ? " مرحله اتصال مدل هنوز انجام نشده." : ""}</div>}
        <form className="brain-compose" onSubmit={sendMessage}><textarea value={draft} onChange={e=>setDraft(e.target.value)} placeholder="مثلاً: برای مدیریت وظایف روزانه یک برنامه طراحی کن…" rows={2}/><button disabled={busy || !draft.trim()}>{busy ? "..." : "ارسال پیام"}</button></form>
      </section>

      <aside className="brain-side">
        <section className="brain-panel">
          <div className="brain-panel-head"><div><h2>وضعیت هسته</h2><p>اجزای اصلی مغز مستقل</p></div></div>
          <div className="brain-feature"><b>موتور استدلال</b><span>آماده اتصال مدل</span></div>
          <div className="brain-feature"><b>حافظه گفت‌وگو</b><span>ذخیره محلی فعال</span></div>
          <div className="brain-feature"><b>مدیریت وظایف</b><span>فعال</span></div>
          <div className="brain-feature"><b>سیستم مهارت‌ها</b><span>زیرساخت اولیه</span></div>
          <div className="brain-provider"><b>اتصال هوش مصنوعی</b><p>برای شروع، یک ارائه‌دهنده مدل رایگان یا کم‌هزینه متصل می‌شود. کلید اتصال فقط در متغیر محرمانه سرور قرار می‌گیرد.</p><span>مرحله بعد: ورود و اتصال ارائه‌دهنده مدل</span></div>
        </section>

        <section className="brain-panel">
          <div className="brain-panel-head"><div><h2>دفتر وظایف</h2><p>فهرست کارهایی که به مغز می‌سپاری</p></div><span className="brain-count">{tasks.length}</span></div>
          <form className="brain-task-form" onSubmit={addTask}><input value={taskDraft} onChange={e=>setTaskDraft(e.target.value)} placeholder="وظیفه جدید…"/><button disabled={!taskDraft.trim()}>+</button></form>
          <div className="brain-tasks">{tasks.length ? tasks.map(task=><label key={task.id} className="brain-task"><input type="checkbox" checked={task.done} onChange={e=>setTasks(old=>old.map(item=>item.id===task.id?{...item,done:e.target.checked}:item))}/><span className={task.done ? "done" : ""}>{task.title}</span><button type="button" onClick={()=>setTasks(old=>old.filter(item=>item.id!==task.id))}>×</button></label>) : <div className="brain-empty">هنوز وظیفه‌ای ثبت نشده.</div>}</div>
        </section>
      </aside>
    </div>
    <footer className="brain-footer">KingFazl Brain · هسته مستقل و قابل‌توسعه</footer>
  </main>;
}
