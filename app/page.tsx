"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Bot, Boxes, CircleHelp, CreditCard, FolderKanban, Gauge, LayoutDashboard, LogOut, Plus, Shield, Wallet, Bell, Settings, ArrowUpLeft, RefreshCw, CheckCircle2, Clock3, AlertCircle } from "lucide-react";

declare global {
  interface Window { Telegram?: { WebApp?: { initData: string; ready: () => void; expand: () => void; close: () => void; colorScheme?: string } } }
}

const API = process.env.NEXT_PUBLIC_KF_API_URL || "https://kingfazl-platform-api.amirmahdi92hv.workers.dev";
type User = { id:string; display_name:string; telegram_user_id:string; telegram_username:string|null; role:string; status:string };
type Project = { id:string; title:string; project_type:string; tier:string; status:string; preview_url?:string|null; created_at:string };
type Tab = "overview"|"projects"|"bots"|"studio"|"wallet"|"support"|"notifications"|"admin";
const nav: {id:Tab;label:string;icon:typeof LayoutDashboard}[] = [
  {id:"overview",label:"نمای کلی",icon:LayoutDashboard},
  {id:"projects",label:"پروژه‌ها",icon:FolderKanban},
  {id:"bots",label:"ربات‌های تلگرام",icon:Bot},
  {id:"studio",label:"کارگاه ساخت",icon:Bot},
  {id:"wallet",label:"کیف پول",icon:Wallet},
  {id:"support",label:"پشتیبانی",icon:CircleHelp},
  {id:"notifications",label:"اعلان‌ها",icon:Bell},
];

export default function Home() {
  const [initData,setInitData]=useState("");
  const [auth,setAuth]=useState<"loading"|"missing"|"ready"|"error">("loading");
  const [error,setError]=useState("");
  const [user,setUser]=useState<User|null>(null);
  const [subscription,setSubscription]=useState<any>(null);
  const [tab,setTab]=useState<Tab>("overview");
  const [projects,setProjects]=useState<Project[]>([]);
  const [orders,setOrders]=useState<any[]>([]);
  const [pricing,setPricing]=useState<any>({KF1:0,KF2:0,KF3:0,currency:"TOMAN"});
  const [aiUsage,setAiUsage]=useState<any>(null);
  const [aiSessions,setAiSessions]=useState<any[]>([]);
  const [activeAiSession,setActiveAiSession]=useState<string|null>(null);
  const [bots,setBots]=useState<any[]>([]);
  const [botTitle,setBotTitle]=useState("");
  const [botDescription,setBotDescription]=useState("");
  const [botToken,setBotToken]=useState("");
  const [priceDraft,setPriceDraft]=useState<any>({KF1:"0",KF2:"0",KF3:"0"});
  const [wallet,setWallet]=useState<any>(null);
  const [topups,setTopups]=useState<any[]>([]);
  const [notifications,setNotifications]=useState<any[]>([]);
  const [support,setSupport]=useState<any[]>([]);
  const [adminData,setAdminData]=useState<any>(null);
  const [title,setTitle]=useState("");
  const [brief,setBrief]=useState("");
  const [previewHtml,setPreviewHtml]=useState<string|null>(null);
  const [previewTitle,setPreviewTitle]=useState("");
  const [previewExpiry,setPreviewExpiry]=useState("");
  const [projectType,setProjectType]=useState("website");
  const [tier,setTier]=useState("KF1");
  const [amount,setAmount]=useState("100000");
  const [receiptFile,setReceiptFile]=useState<File|null>(null);
  const [ticketSubject,setTicketSubject]=useState("");
  const [ticketMessage,setTicketMessage]=useState("");
  const [aiPrompt,setAiPrompt]=useState("");
  const [aiAnswer,setAiAnswer]=useState("");
  const [adminTopups,setAdminTopups]=useState<any[]>([]);
  const [adminSupport,setAdminSupport]=useState<any[]>([]);
  const [adminUsers,setAdminUsers]=useState<any[]>([]);
  const [adminProjects,setAdminProjects]=useState<any[]>([]);
  const [adminAudit,setAdminAudit]=useState<any[]>([]);
  const [userSearch,setUserSearch]=useState("");
  const [supportReply,setSupportReply]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");

  const request=useCallback(async (path:string, options:RequestInit={})=>{
    if(!initData) throw new Error("ورود تلگرام در دسترس نیست.");
    const response=await fetch(API+path,{...options,headers:{"content-type":"application/json","X-Telegram-Init-Data":initData,...(options.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||"درخواست انجام نشد.");
    return data;
  },[initData]);

  const loadCore=useCallback(async()=>{
    const [me,p,w,t,n,s,o,pr,aiu]=await Promise.all([
      request("/api/me"),request("/api/projects"),request("/api/wallet"),request("/api/topups"),request("/api/notifications"),request("/api/support"),request("/api/orders"),request("/api/pricing"),request("/api/ai/usage")
    ]);
    setUser(me.user);setSubscription(me.subscription||null);setProjects(p.projects||[]);setWallet(w);setTopups(t.requests||[]);setNotifications(n.notifications||[]);setSupport(s.tickets||[]);setOrders(o.orders||[]);setPricing(pr.pricing||{KF1:0,KF2:0,KF3:0,currency:"TOMAN"});setAiUsage(aiu);
  },[request]);

  useEffect(()=>{
    let cancelled=false;
    const connect=async()=>{
      try{
        // Telegram's WebApp script can initialize after the page hydrates.
        // Wait briefly for a real initData payload instead of failing after one read.
        let telegramInitData="";
        const deadline=Date.now()+8000;
        while(!cancelled&&Date.now()<deadline){
          const webApp=window.Telegram?.WebApp;
          if(webApp){
            webApp.ready();
            webApp.expand();
            if(typeof webApp.initData==="string"&&webApp.initData.trim()){
              telegramInitData=webApp.initData;
              break;
            }
          }
          await new Promise(resolve=>window.setTimeout(resolve,200));
        }
        if(cancelled)return;
        if(!telegramInitData){setAuth("missing");return;}
        setInitData(telegramInitData);
        const response=await fetch(API+"/api/auth/telegram",{method:"POST",headers:{"content-type":"application/json","X-Telegram-Init-Data":telegramInitData},body:"{}"});
        const data=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(data.error||"ورود انجام نشد.");
        if(cancelled)return;
        setUser(data.user);if(data.user?.role==="admin")setTab("admin");setAuth("ready");
      }catch(e){if(!cancelled){setError(e instanceof Error?e.message:"خطای اتصال");setAuth("error");}}
    };
    connect();
    return()=>{cancelled=true;};
  },[]);

  useEffect(()=>{if(auth==="ready"&&initData){loadCore().catch(e=>setError(e instanceof Error?e.message:"خطا در دریافت اطلاعات"));}},[auth,initData,loadCore]);
  useEffect(()=>{if(auth==="ready"&&tab==="studio")loadAiSessions();},[auth,tab,request]);
  useEffect(()=>{if(auth==="ready"&&tab==="bots")loadBots();},[auth,tab,request]);

  useEffect(()=>{
    if(tab==="admin"&&user?.role==="admin"){
      Promise.all([request("/api/admin/overview"),request("/api/admin/topups"),request("/api/admin/settings"),request("/api/admin/support"),request("/api/admin/users"),request("/api/admin/projects"),request("/api/admin/audit")]).then(([overview,topupData,settings,supportData,usersData,projectsData,auditData])=>{setAdminData(overview);setAdminTopups(topupData.requests||[]);setAdminSupport(supportData.tickets||[]);setAdminUsers(usersData.users||[]);setAdminProjects(projectsData.projects||[]);setAdminAudit(auditData.events||[]);const p=settings.settings?.find((x:any)=>x.key==="pricing");if(p){const v=JSON.parse(p.value_json);setPriceDraft({KF1:String(v.KF1||0),KF2:String(v.KF2||0),KF3:String(v.KF3||0)});setPricing(v);}}).catch(e=>setNotice(e instanceof Error?e.message:"خطا"));
    }
  },[tab,user,request]);

  async function loadAiSessions(){try{const data=await request("/api/ai/sessions");setAiSessions(data.sessions||[]);}catch(x){setNotice(x instanceof Error?x.message:"دریافت تاریخچه ممکن نشد.");}}
  async function loadBots(){try{const data=await request("/api/bots");setBots(data.bots||[]);}catch(x){setNotice(x instanceof Error?x.message:"دریافت ربات‌ها ممکن نشد.");}}
  async function createBot(e:React.FormEvent){e.preventDefault();setBusy(true);setNotice("");try{const data=await request("/api/bots",{method:"POST",body:JSON.stringify({title:botTitle,description:botDescription,token:botToken})});setBotToken("");setBotDescription("");setBotTitle("");await loadBots();setNotice("ربات ساخته و برای ۷۲ ساعت فعال شد: @"+data.bot.username);}catch(x){setNotice(x instanceof Error?x.message:"ساخت ربات ناموفق بود.");}finally{setBusy(false);}}
  async function deleteBot(id:string){setBusy(true);try{await request("/api/bots/"+id,{method:"DELETE"});await loadBots();setNotice("ربات متوقف و اتصال آن قطع شد.");}catch(x){setNotice(x instanceof Error?x.message:"توقف ربات ناموفق بود.");}finally{setBusy(false);}}
  async function openAiSession(id:string){setBusy(true);try{const data=await request("/api/ai/sessions/"+id);const answer=(data.messages||[]).filter((m:any)=>m.role==="assistant").map((m:any)=>m.content).join("\n\n");setAiAnswer(answer);setActiveAiSession(id);}catch(x){setNotice(x instanceof Error?x.message:"بازکردن گفت‌وگو ممکن نشد.");}finally{setBusy(false);}}

  const refresh=async()=>{setBusy(true);setNotice("");try{await loadCore();setNotice("اطلاعات به‌روز شد.");}catch(e){setNotice(e instanceof Error?e.message:"خطا");}finally{setBusy(false);}};
  async function createProject(e:React.FormEvent){e.preventDefault();setBusy(true);setNotice("");try{await request("/api/projects",{method:"POST",body:JSON.stringify({title,brief,project_type:projectType,tier})});setTitle("");setBrief("");await loadCore();setNotice("پروژه ساخته شد.");setTab("projects");}catch(x){setNotice(x instanceof Error?x.message:"خطا");}finally{setBusy(false);}}
  async function createTopup(e:React.FormEvent){e.preventDefault();setBusy(true);setNotice("");try{const created=await request("/api/topups",{method:"POST",body:JSON.stringify({amount_toman:Number(amount)})});const hadReceipt=Boolean(receiptFile);let notified=Boolean(created.admin_notified);if(receiptFile){const uploaded=await request("/api/topups/"+created.request.id+"/receipt",{method:"POST",headers:{"content-type":receiptFile.type},body:receiptFile});notified=Boolean(uploaded.admin_notified);setReceiptFile(null);}await loadCore();setNotice(hadReceipt?(notified?"درخواست و فایل رسید برای مدیر تلگرام ارسال شد.":"درخواست ثبت شد، اما ارسال رسید به تلگرام ناموفق بود."):"درخواست شارژ ثبت شد؛ پس از بارگذاری رسید، فایل برای مدیر ارسال می‌شود.");}catch(x){setNotice(x instanceof Error?x.message:"خطا");}finally{setBusy(false);}}
  async function createTicket(e:React.FormEvent){e.preventDefault();setBusy(true);setNotice("");try{const result=await request("/api/support",{method:"POST",body:JSON.stringify({subject:ticketSubject,message:ticketMessage})});setTicketSubject("");setTicketMessage("");await loadCore();setNotice(result.admin_notified?"درخواست ثبت و به تلگرام مدیر ارسال شد.":"درخواست ثبت شد، اما اعلان تلگرامی ارسال نشد؛ در پنل مدیریت قابل مشاهده است.");}catch(x){setNotice(x instanceof Error?x.message:"خطا");}finally{setBusy(false);}}
  async function markRead(id:string){try{await request("/api/notifications/"+id+"/read",{method:"POST",body:"{}"});await loadCore();}catch(x){setNotice(x instanceof Error?x.message:"خطا");}}
  async function payOrder(id:string){setBusy(true);try{await request("/api/orders/"+id+"/pay",{method:"POST",body:"{}"});await loadCore();setNotice("پرداخت از کیف پول انجام شد.");}catch(x){setNotice(x instanceof Error?x.message:"خطا");}finally{setBusy(false);}}



  function downloadPreview(){if(!previewHtml)return;const blob=new Blob([previewHtml],{type:"text/html;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=(previewTitle||"kingfazl-preview").replace(/[^a-z0-9آ-ی_-]+/gi,"-")+".html";a.click();URL.revokeObjectURL(url);}
  async function setProjectStatus(id:string,status:"paused"|"draft"|"archived"){setBusy(true);try{await request("/api/projects/"+id,{method:"PATCH",body:JSON.stringify({status})});await loadCore();setNotice(status==="paused"?"پروژه متوقف شد.":status==="draft"?"پروژه ادامه پیدا کرد.":"پروژه حذف و بایگانی شد.");}catch(x){setNotice(x instanceof Error?x.message:"تغییر وضعیت پروژه ناموفق بود.");}finally{setBusy(false);}}
  async function archiveProject(id:string){if(!window.confirm("این پروژه از فهرستت حذف شود؟"))return;await setProjectStatus(id,"archived");}
  async function changeAdminProjectStatus(id:string,status:"paused"|"draft"|"archived"){setBusy(true);try{await request("/api/admin/projects/"+id,{method:"PATCH",body:JSON.stringify({status})});const r=await request("/api/admin/projects");setAdminProjects(r.projects||[]);setNotice("وضعیت پروژه به‌روزرسانی شد.");}catch(x){setNotice(x instanceof Error?x.message:"تغییر وضعیت پروژه ناموفق بود.");}finally{setBusy(false);}}
  async function generateProject(id:string,name:string){setBusy(true);setNotice("");try{const data=await request("/api/projects/"+id+"/generate",{method:"POST",body:"{}"});setPreviewHtml(data.html);setPreviewTitle(name);setPreviewExpiry(new Date(Date.now()+72*60*60*1000).toLocaleString("fa-IR"));await loadCore();setNotice("پیش‌نمایش ایمن ساخته شد؛ تا ۷۲ ساعت در دسترس است.");}catch(x){setNotice(x instanceof Error?x.message:"خطا");}finally{setBusy(false);}}
  async function openProjectPreview(id:string,name:string){setBusy(true);try{const data=await request("/api/projects/"+id+"/artifact");setPreviewHtml(data.html);setPreviewTitle(name);setPreviewExpiry(new Date(data.expires_at).toLocaleString("fa-IR"));}catch(x){setNotice(x instanceof Error?x.message:"خطا");}finally{setBusy(false);}}
  async function createOrder(tierName:string){setBusy(true);setNotice("");try{await request("/api/orders",{method:"POST",body:JSON.stringify({tier:tierName})});await loadCore();setNotice("سفارش پلن ثبت شد؛ برای پرداخت از کیف پول اقدام کن.");}catch(x){setNotice(x instanceof Error?x.message:"خطا");}finally{setBusy(false);}}
  async function changeUserStatus(id:string,status:"active"|"suspended"){setBusy(true);try{await request("/api/admin/users/"+id+"/status",{method:"POST",body:JSON.stringify({status})});const r=await request("/api/admin/users?q="+encodeURIComponent(userSearch));setAdminUsers(r.users||[]);setNotice("وضعیت حساب کاربر به‌روزرسانی شد.");}catch(x){setNotice(x instanceof Error?x.message:"خطا");}finally{setBusy(false);}}
  async function searchAdminUsers(e:React.FormEvent){e.preventDefault();try{const r=await request("/api/admin/users?q="+encodeURIComponent(userSearch));setAdminUsers(r.users||[]);}catch(x){setNotice(x instanceof Error?x.message:"خطا");}}
  async function replySupport(id:string){setBusy(true);try{const message=supportReply[id]?.trim();if(!message)throw new Error("متن پاسخ را وارد کن.");const result=await request("/api/admin/support/"+id,{method:"POST",body:JSON.stringify({message,status:"waiting_user"})});setSupportReply(v=>({...v,[id]:""}));const r=await request("/api/admin/support");setAdminSupport(r.tickets||[]);setNotice(result.telegram_delivered?"پاسخ پشتیبانی برای کاربر ارسال شد.":"پاسخ ثبت شد، اما ارسال تلگرامی به کاربر ناموفق بود.");}catch(x){setNotice(x instanceof Error?x.message:"خطا");}finally{setBusy(false);}}
  async function savePricing(e:React.FormEvent){e.preventDefault();setBusy(true);try{const value={KF1:Number(priceDraft.KF1),KF2:Number(priceDraft.KF2),KF3:Number(priceDraft.KF3),currency:"TOMAN"};await request("/api/admin/settings",{method:"PATCH",body:JSON.stringify({key:"pricing",value})});setPricing(value);setNotice("قیمت پلن‌ها ذخیره شد.");}catch(x){setNotice(x instanceof Error?x.message:"خطا");}finally{setBusy(false);}}

  async function planIdea(e:React.FormEvent){e.preventDefault();setBusy(true);setNotice("");setAiAnswer("");try{const data=await request("/api/ai/plan",{method:"POST",body:JSON.stringify({prompt:aiPrompt})});setAiAnswer(data.answer||"");setActiveAiSession(data.session_id||null);setAiPrompt("");await loadAiSessions();setNotice("طرح اولیه آماده شد و در حافظه ثبت شد.");}catch(x){setNotice(x instanceof Error?x.message:"خطا");}finally{setBusy(false);}}
  async function viewReceipt(id:string){const popup=window.open("about:blank","_blank");try{const response=await fetch(API+"/api/admin/topups/"+id+"/receipt",{headers:{"X-Telegram-Init-Data":initData}});if(!response.ok)throw new Error("دریافت رسید ممکن نشد.");const blob=await response.blob();const url=URL.createObjectURL(blob);if(popup){popup.location.href=url;window.setTimeout(()=>URL.revokeObjectURL(url),120000);}else{const a=document.createElement("a");a.href=url;a.download="kingfazl-receipt-"+id+(blob.type==="application/pdf"?".pdf":".jpg");a.click();window.setTimeout(()=>URL.revokeObjectURL(url),120000);}}catch(x){popup?.close();setNotice(x instanceof Error?x.message:"خطا");}}
  async function reviewTopup(id:string,decision:"approve"|"reject"){setBusy(true);setNotice("");try{await request("/api/admin/topups/"+id+"/review",{method:"POST",body:JSON.stringify({decision,payment_verified:true,note:decision==="approve"?"واریز مستقل بررسی شد.":"نیازمند بررسی مجدد"})});const [overview,topupData]=await Promise.all([request("/api/admin/overview"),request("/api/admin/topups")]);setAdminData(overview);setAdminTopups(topupData.requests||[]);setNotice("درخواست شارژ بررسی شد.");}catch(x){setNotice(x instanceof Error?x.message:"خطا");}finally{setBusy(false);}}

  const unread=useMemo(()=>notifications.filter(x=>!x.read_at).length,[notifications]);
  const balance=wallet?.wallet?.balance_toman??0;
  const money=(n:number)=>new Intl.NumberFormat("fa-IR").format(n||0)+" تومان";
  const date=(v:string)=>v?new Date(v).toLocaleDateString("fa-IR"):"—";

  if(auth==="loading")return <main className="kf-gate"><div className="kf-mark">KF</div><div className="kf-spinner"/><h1>در حال اتصال به KingFazl</h1><p>در حال بررسی نشست امن تلگرام…</p></main>;
  if(auth==="missing"||auth==="error")return <main className="kf-gate"><div className="kf-mark">KF</div><h1>{auth==="missing"?"ورود از تلگرام لازم است":"اتصال برقرار نشد"}</h1><p>{auth==="missing"?"این پنل باید از طریق دکمه Mini App ربات KingFazl باز شود.":"ارتباط با سرویس برقرار نشد."}</p>{error&&<div className="kf-alert">{error}</div>}<button className="kf-btn" onClick={()=>window.location.reload()}><RefreshCw size={16}/> تلاش دوباره</button></main>;

  const active=nav.find(x=>x.id===tab);
  return <main className="kf-app" dir="rtl">
    <aside className="kf-sidebar">
      <div className="kf-brand"><div className="kf-mark">KF</div><div><b>KingFazl</b><small>IDEA FACTORY</small></div></div>
      <div className="kf-workspace"><span className="kf-pulse"/> هسته مرکزی فعال</div>
      <div className="kf-nav-label">فضای کاری</div>
      {nav.map(item=><button key={item.id} className={"kf-nav "+(tab===item.id?"active":"")} onClick={()=>{setTab(item.id);setNotice("");}}><item.icon size={18}/><span>{item.label}</span>{item.id==="notifications"&&unread>0?<i>{unread}</i>:null}</button>)}
      {user?.role==="admin"&&<><div className="kf-nav-label">مدیریت سیستم</div><button className={"kf-nav "+(tab==="admin"?"active":"")} onClick={()=>setTab("admin")}><Shield size={18}/><span>پنل مدیریت</span></button></>}
      <div className="kf-side-bottom"><div className="kf-security"><Shield size={17}/><div><b>اتصال امن تلگرام</b><small>شناسه تأییدشده سمت سرور</small></div></div><div className="kf-profile"><div className="kf-avatar">KF</div><div><b>{user?.display_name||"کاربر"}</b><small>{user?.role==="admin"?"مدیر سیستم":"حساب کاربری"}</small></div></div></div>
    </aside>
    <section className="kf-main">
      <header className="kf-topbar"><div><div className="kf-crumb">KingFazl <span>/</span> {active?.label||"پنل مدیریت"}</div><h1>{active?.label||"پنل مدیریت"}</h1></div><div className="kf-top-actions"><button className="kf-icon-btn" onClick={refresh} aria-label="به‌روزرسانی"><RefreshCw size={17}/></button><button className="kf-icon-btn" onClick={()=>setTab("notifications")} aria-label="اعلان‌ها"><Bell size={17}/>{unread>0&&<i/>}</button><div className="kf-avatar">{user?.display_name?.slice(0,1)||"K"}</div></div></header>
      <div className="kf-content">
        {notice&&<div className="kf-notice"><CheckCircle2 size={16}/>{notice}<button onClick={()=>setNotice("")}>×</button></div>}
        {tab==="overview"&&<><section className="kf-welcome"><div><span className="kf-eyebrow">YOUR CREATIVE COMMAND CENTER</span><h2>سلام {user?.display_name||"کاربر"}، آماده ساختیم؟</h2><small className="kf-current-plan">پلن فعلی: {subscription?.tier||"بدون اشتراک"}</small><p>ایده‌ات را انتخاب کن؛ KingFazl زیرساخت تبدیل آن به محصول را مدیریت می‌کند.</p></div><div className="kf-orb"><span>KF</span></div></section>
          <div className="kf-stats"><article><span><FolderKanban/></span><small>پروژه‌های فعال</small><b>{projects.length.toLocaleString("fa-IR")} / ۳</b></article><article><span><Wallet/></span><small>موجودی کیف پول</small><b>{money(balance)}</b></article><article><span><Bell/></span><small>اعلان خوانده‌نشده</small><b>{unread.toLocaleString("fa-IR")}</b></article></div>
          <section className="kf-section-head"><div><h2>شروع سریع</h2><p>یک مسیر را انتخاب کن و وارد فضای مستقل آن شو.</p></div></section>
          <div className="kf-quick-grid">{user?.role==="admin"&&<button onClick={()=>setTab("admin")}><Shield/><b>پنل مدیریت</b><small>مدیریت کاربران، پشتیبانی و پرداخت‌ها</small><ArrowUpLeft/></button>}<button onClick={()=>setTab("projects")}><FolderKanban/><b>ساخت پروژه جدید</b><small>وب‌سایت، فروشگاه، بات و اپ</small><ArrowUpLeft/></button><button onClick={()=>setTab("studio")}><Bot/><b>کارگاه هوشمند</b><small>تبدیل ایده به طرح اجرایی</small><ArrowUpLeft/></button><button onClick={()=>setTab("wallet")}><CreditCard/><b>کیف پول و پلن‌ها</b><small>شارژ و مدیریت سفارش‌ها</small><ArrowUpLeft/></button><button onClick={()=>setTab("support")}><CircleHelp/><b>پشتیبانی</b><small>ارتباط مستقیم با تیم KingFazl</small><ArrowUpLeft/></button></div>
          <section className="kf-panel"><div className="kf-panel-head"><div><h3>آخرین پروژه‌ها</h3><p>پروژه‌های اخیر فضای کاری تو</p></div><button className="kf-link" onClick={()=>setTab("projects")}>همه پروژه‌ها ←</button></div>{projects.length?projects.slice(0,4).map(p=><div className="kf-list-row" key={p.id}><div className="kf-row-icon"><Boxes/></div><div className="kf-row-main"><b>{p.title}</b><small>{p.project_type} · {p.tier}</small></div><span className="kf-status">{p.status}</span><time>{date(p.created_at)}</time></div>):<div className="kf-empty">هنوز پروژه‌ای نساختی. اولین ایده‌ات را به KingFazl بسپار.</div>}</section>
        </>}
        {(tab==="projects"||tab==="bots")&&<section className="kf-panel"><h2>پروژه‌ها و ربات‌های من</h2><form className="kf-form" onSubmit={createProject}><h3>ساخت پروژه</h3><label>نام پروژه</label><input value={title} onChange={e=>setTitle(e.target.value)} maxLength={80} required/><label>شرح ایده</label><textarea value={brief} onChange={e=>setBrief(e.target.value)} maxLength={3000} rows={4}></textarea><label>نوع محصول</label><select value={projectType} onChange={e=>setProjectType(e.target.value)}><option value="website">وب‌سایت</option><option value="store">فروشگاه آنلاین</option><option value="telegram_bot">ربات تلگرام</option><option value="mini_app">تلگرام Mini App</option><option value="mobile_app">اپلیکیشن موبایل</option><option value="ai_agent">عامل هوش مصنوعی</option><option value="api">API و بک‌اند</option><option value="other">ایده دیگر</option></select><label>پلن</label><select value={tier} onChange={e=>setTier(e.target.value)}><option>KF1</option><option>KF2</option><option>KF3</option></select><button className="kf-btn" disabled={busy}>ایجاد پروژه</button></form><h3>پروژه‌های ثبت‌شده</h3>{projects.length?projects.map((p:any)=><div className="kf-project-card" key={p.id}><div className="kf-row-icon"><FolderKanban/></div><div className="kf-project-info"><b>{p.title}</b><small>{p.project_type} · {p.tier} · {p.status==="paused"?"متوقف":p.status==="preview"?"پیش‌نمایش آماده":p.status==="building"?"در حال ساخت":p.status}</small></div>{p.status==="paused"?<button className="kf-small-btn" disabled={busy} onClick={()=>setProjectStatus(p.id,"draft")}>ادامه</button>:<button className="kf-small-btn" disabled={busy||p.status==="building"} onClick={()=>setProjectStatus(p.id,"paused")}>توقف</button>}{p.status!=="paused"&&<button className="kf-small-btn" disabled={busy||p.status==="building"} onClick={()=>p.status==="preview"?openProjectPreview(p.id,p.title):generateProject(p.id,p.title)}>{p.status==="preview"?"مشاهده":"ساخت پیش‌نمایش"}</button>}<button className="kf-small-btn kf-danger-btn" disabled={busy||p.status==="building"} onClick={()=>archiveProject(p.id)}>حذف</button></div>):<div className="kf-empty">هنوز پروژه‌ای نساختی. اولین ایده‌ات را به KingFazl بسپار.</div>}<h3>ساخت ربات تلگرام (۷۲ ساعت آزمایشی)</h3><form className="kf-form" onSubmit={createBot}><label>نام دلخواه ربات</label><input value={botTitle} onChange={e=>setBotTitle(e.target.value)} maxLength={80} placeholder="نام ربات"/><label>توکن BotFather</label><input type="password" value={botToken} onChange={e=>setBotToken(e.target.value)} autoComplete="off" maxLength={120} placeholder="توکن را فقط اینجا وارد کن" required/><label>شرح وظیفه ربات</label><textarea value={botDescription} onChange={e=>setBotDescription(e.target.value)} maxLength={1200} rows={5} required></textarea><button className="kf-btn" disabled={busy || botToken.trim().length === 0 || botDescription.trim().length === 0}>ساخت و راه‌اندازی ربات</button></form><p className="kf-hint">توکن رمزنگاری می‌شود. هر ربات ۷۲ ساعت و حداکثر ۱۰۰ پاسخ هوشمند با فاصله حداقل ۲ ثانیه دارد. از رباتی استفاده کن که Webhook قبلی ندارد.</p><h3>ربات‌های من</h3>{bots.map((b:any)=><div className="kf-list-row" key={b.id}><b>{b.title}</b><span>@{b.bot_username}</span><span>{b.status==="active"?"فعال":"منقضی"}</span><span>{date(b.expires_at)}</span><button className="kf-small-btn" disabled={busy} onClick={()=>deleteBot(b.id)}>توقف</button></div>)}</section>}
        {tab==="studio"&&<><section className="kf-welcome"><div><span className="kf-eyebrow">AI BUILD WORKSPACE</span><h2>کارگاه ساخت KingFazl</h2><p>ایده‌ات را شرح بده تا مغز KingFazl طرح اجرایی و نقشه محصول بسازد.</p></div><div className="kf-orb"><Bot/></div></section><div className="kf-stats"><article><span><Bot/></span><small>استفاده امروز از AI</small><b>{aiUsage?.usage?.request_count??0} / {aiUsage?.limit??5}</b></article><article><span><Activity/></span><small>حافظه طرح‌ها</small><b>ذخیره در D1</b></article><article><span><Gauge/></span><small>اجرای کد</small><b>ایزوله‌سازی در حال توسعه</b></article></div><div className="kf-two-col"><form className="kf-panel kf-form" onSubmit={planIdea}><h3>تبدیل ایده به نقشه محصول</h3><p>موضوع، مخاطب و قابلیت‌هایی که در ذهن داری را بنویس.</p><textarea value={aiPrompt} onChange={e=>setAiPrompt(e.target.value)} maxLength={5000} rows={8} placeholder="مثلاً یک فروشگاه آنلاین فارسی با پنل مدیریت، کیف پول، درگاه پرداخت و ربات تلگرام می‌خواهم…" required/><button className="kf-btn" disabled={busy||aiPrompt.trim().length<8}><Bot size={16}/> تحلیل و طراحی ایده</button></form><section className="kf-panel"><div className="kf-panel-head"><div><h3>خروجی مغز KingFazl</h3><p>نقشه اجرایی تولیدشده توسط مدل متصل</p></div><Bot/></div>{aiAnswer?<div className="kf-ai-answer">{aiAnswer}</div>:<div className="kf-empty">شرح ایده را وارد کن تا نقشه محصول اینجا نمایش داده شود.</div>}</section></div><section className="kf-panel"><div className="kf-panel-head"><div><h3>تاریخچه گفت‌وگوهای هوشمند</h3><p>طرح‌های قبلی ذخیره‌شده در حساب تو</p></div><button className="kf-small-btn" onClick={loadAiSessions}>به‌روزرسانی</button></div>{aiSessions.length?aiSessions.map((s:any)=><div className="kf-list-row" key={s.id}><div className="kf-row-icon"><Activity/></div><div className="kf-row-main"><b>{s.title}</b><small>{date(s.updated_at)}</small></div><button className="kf-small-btn" disabled={busy} onClick={()=>openAiSession(s.id)}>{activeAiSession===s.id?"گفت‌وگوی باز":"مشاهده گفت‌وگو"}</button></div>):<div className="kf-empty">هنوز گفت‌وگوی ذخیره‌شده‌ای وجود ندارد.</div>}</section></>}
        {tab==="wallet"&&<><section className="kf-wallet-hero"><div><span>موجودی قابل استفاده</span><strong>{money(balance)}</strong><small>مبالغ به تومان ثبت می‌شوند.</small></div><div className="kf-wallet-icon"><Wallet size={34}/></div></section><div className="kf-two-col"><form className="kf-panel kf-form" onSubmit={createTopup}><h3>درخواست شارژ کیف پول</h3><p>پس از ثبت درخواست، مدیر واریز بانکی را مستقل بررسی می‌کند.</p><label>مبلغ (تومان)</label><input type="number" min="10000" max="500000000" step="10000" value={amount} onChange={e=>setAmount(e.target.value)} required/><label>رسید پرداخت (اختیاری)</label><input type="file" accept="image/jpeg,image/png,application/pdf" onChange={e=>setReceiptFile(e.target.files?.[0]||null)}/><button className="kf-btn" disabled={busy}>ثبت درخواست شارژ</button><div className="kf-hint">فقط JPG، PNG یا PDF تا ۱ مگابایت پذیرفته می‌شود. رسید به‌تنهایی تأیید پرداخت محسوب نمی‌شود.</div></form><section className="kf-panel"><h3>درخواست‌های شارژ</h3>{topups.length?topups.map(t=><div className="kf-list-row" key={t.id}><div className="kf-row-icon"><CreditCard/></div><div className="kf-row-main"><b>{money(t.amount_toman)}</b><small>{date(t.submitted_at)}</small></div><span className="kf-status">{t.status}</span></div>):<div className="kf-empty">درخواستی ثبت نشده است.</div>}</section></div><section className="kf-panel"><h3>پلن‌های KingFazl</h3><div className="kf-plan-grid">{(["KF1","KF2","KF3"] as const).map((plan,i)=><div className="kf-plan" key={plan}><span>{plan}</span><b>{money(Number(pricing[plan]||0))}</b><small>{["شروع و تجربه","امکانات حرفه‌ای","امکانات پیشرفته"][i]}</small><button className="kf-small-btn" disabled={busy||!Number(pricing[plan]||0)} onClick={()=>createOrder(plan)}>ثبت سفارش</button></div>)}</div></section><section className="kf-panel"><h3>سفارش‌های من</h3>{orders.length?orders.map(o=><div className="kf-list-row" key={o.id}><div className="kf-row-icon"><CreditCard/></div><div className="kf-row-main"><b>{o.tier} · {money(o.amount_toman)}</b><small>{date(o.created_at)}</small></div><span className="kf-status">{o.status}</span>{o.status==="pending"&&<button className="kf-small-btn" disabled={busy} onClick={()=>payOrder(o.id)}>پرداخت از کیف پول</button>}</div>):<div className="kf-empty">سفارشی ثبت نشده است.</div>}</section><section className="kf-panel"><h3>تراکنش‌های اخیر</h3>{(wallet?.transactions||[]).length?(wallet.transactions).map((t:any)=><div className="kf-list-row" key={t.id}><div className="kf-row-icon"><Activity/></div><div className="kf-row-main"><b>{t.kind}</b><small>{t.note||t.status}</small></div><strong className={t.amount_toman<0?"kf-negative":"kf-positive"}>{money(t.amount_toman)}</strong></div>):<div className="kf-empty">تراکنشی وجود ندارد.</div>}</section></>}
        {tab==="support"&&<><section className="kf-section-head"><div><h2>مرکز پشتیبانی</h2><p>درخواستت را ثبت کن تا در پنل پشتیبانی پیگیری شود.</p></div><a className="kf-small-btn" href="https://t.me/Amir_git7" target="_blank" rel="noreferrer">پشتیبانی مستقیم در تلگرام</a></section><div className="kf-two-col"><form className="kf-panel kf-form" onSubmit={createTicket}><h3>درخواست جدید</h3><label>موضوع</label><input value={ticketSubject} onChange={e=>setTicketSubject(e.target.value)} maxLength={120} required placeholder="موضوع درخواست"/><label>شرح درخواست</label><textarea value={ticketMessage} onChange={e=>setTicketMessage(e.target.value)} maxLength={4000} rows={5} required placeholder="توضیحات…"/><button className="kf-btn" disabled={busy}>ثبت درخواست</button></form><section className="kf-panel"><h3>درخواست‌های من</h3>{support.length?support.map(t=><div className="kf-list-row" key={t.id}><div className="kf-row-icon"><CircleHelp/></div><div className="kf-row-main"><b>{t.subject}</b><small>{date(t.created_at)}</small></div><span className="kf-status">{t.status}</span></div>):<div className="kf-empty">درخواستی ثبت نشده است.</div>}</section></div></>}
        {tab==="notifications"&&<section className="kf-panel"><div className="kf-panel-head"><div><h3>اعلان‌ها</h3><p>اطلاعیه‌ها و رویدادهای حساب</p></div><Bell/></div>{notifications.length?notifications.map(n=><div className="kf-list-row" key={n.id}><div className="kf-row-icon"><Bell/></div><div className="kf-row-main"><b>{n.title}</b><small>{n.body} · {date(n.created_at)}</small></div>{!n.read_at&&<button className="kf-small-btn" onClick={()=>markRead(n.id)}>خواندم</button>}</div>):<div className="kf-empty">اعلان تازه‌ای نداری.</div>}</section>}
        {tab==="admin"&&user?.role==="admin"&&<><section className="kf-section-head"><div><h2>کنسول مدیریت</h2><p>نمای کلی عملیات KingFazl</p></div><span className="kf-admin-tag"><Shield size={14}/> مدیر سیستم</span></section><div className="kf-stats"><article><span><FolderKanban/></span><small>کاربران فعال</small><b>{adminData?.users?.n??"—"}</b></article><article><span><Boxes/></span><small>پروژه‌ها</small><b>{adminData?.projects?.n??"—"}</b></article><article><span><CreditCard/></span><small>درخواست شارژ باز</small><b>{adminData?.topups?.n??"—"}</b></article></div><div className="kf-two-col"><section className="kf-panel"><h3>عملیات مالی</h3><div className="kf-list-row"><div className="kf-row-icon"><Wallet/></div><div className="kf-row-main"><b>مجموع موجودی کیف پول‌ها</b><small>جمع موجودی کاربران</small></div><strong>{money(adminData?.wallet?.n||0)}</strong></div><div className="kf-list-row"><div className="kf-row-icon"><Clock3/></div><div className="kf-row-main"><b>سفارش‌های در انتظار</b><small>پرداخت نشده</small></div><strong>{adminData?.orders?.n??"—"}</strong></div><div className="kf-list-row"><div className="kf-row-icon"><Activity/></div><div className="kf-row-main"><b>ساخت‌های فعال</b><small>صف و در حال اجرا</small></div><strong>{adminData?.builds?.n??"—"}</strong></div></section><section className="kf-panel"><h3>وضعیت زیرساخت</h3><div className="kf-service-line"><CheckCircle2/> API و پایگاه داده متصل</div><div className="kf-service-line"><CheckCircle2/> موتور Workers AI متصل</div><div className="kf-service-line"><AlertCircle/> محیط ایزوله ساخت هنوز متصل نیست</div><div className="kf-service-line"><AlertCircle/> درگاه پرداخت آنلاین متصل نیست</div></section></div><form className="kf-panel kf-form" onSubmit={savePricing}><h3>مدیریت قیمت پلن‌ها</h3><label>قیمت KF1 (تومان)</label><input type="number" min="0" value={priceDraft.KF1} onChange={e=>setPriceDraft((v:any)=>({...v,KF1:e.target.value}))}/><label>قیمت KF2 (تومان)</label><input type="number" min="0" value={priceDraft.KF2} onChange={e=>setPriceDraft((v:any)=>({...v,KF2:e.target.value}))}/><label>قیمت KF3 (تومان)</label><input type="number" min="0" value={priceDraft.KF3} onChange={e=>setPriceDraft((v:any)=>({...v,KF3:e.target.value}))}/><button className="kf-btn" disabled={busy}>ذخیره قیمت‌ها</button></form><section className="kf-panel"><div className="kf-panel-head"><div><h3>صف پشتیبانی</h3><p>پاسخ مستقیم به درخواست‌های کاربران</p></div><CircleHelp/></div>{adminSupport.length?adminSupport.map(t=><div className="kf-admin-ticket" key={t.id}><div className="kf-list-row"><div className="kf-row-main"><b>{t.subject} · {t.display_name}</b><small>{t.telegram_user_id} · {t.status}</small></div><span className="kf-status">{t.status}</span></div><p>{t.last_message||"بدون پیام"}</p>{t.status!=="closed"&&<div className="kf-reply-row"><input value={supportReply[t.id]||""} onChange={e=>setSupportReply(v=>({...v,[t.id]:e.target.value}))} placeholder="پاسخ پشتیبانی…"/><button className="kf-small-btn" disabled={busy} onClick={()=>replySupport(t.id)}>ارسال پاسخ</button></div>}</div>):<div className="kf-empty">درخواست پشتیبانی وجود ندارد.</div>}</section><section className="kf-panel"><div className="kf-panel-head"><div><h3>درخواست‌های شارژ کیف پول</h3><p>تأیید فقط پس از بررسی مستقل واریز بانکی</p></div><CreditCard/></div>{adminTopups.filter(t=>["submitted","under_review"].includes(t.status)).length?adminTopups.filter(t=>["submitted","under_review"].includes(t.status)).map(t=><div className="kf-list-row" key={t.id}><div className="kf-row-icon"><Wallet/></div><div className="kf-row-main"><b>{t.display_name} · {money(t.amount_toman)}</b><small>شناسه تلگرام: {t.telegram_user_id} · {date(t.submitted_at)}</small></div>{t.receipt_object_key?<button className="kf-small-btn" disabled={busy} onClick={()=>viewReceipt(t.id)}>مشاهده رسید</button>:<span className="kf-status">منتظر رسید</span>}<button className="kf-small-btn kf-danger-btn" disabled={busy} onClick={()=>reviewTopup(t.id,"reject")}>رد</button><button className="kf-small-btn" disabled={busy||!t.receipt_object_key} title={!t.receipt_object_key?"ابتدا رسید باید ثبت شود.":""} onClick={()=>reviewTopup(t.id,"approve")}>تأیید واریز</button></div>):<div className="kf-empty">درخواست باز برای بررسی وجود ندارد.</div>}</section><section className="kf-panel"><div className="kf-panel-head"><div><h3>مدیریت کاربران</h3><p>جست‌وجو با نام یا شناسه تلگرام</p></div><Shield/></div><form className="kf-reply-row" onSubmit={searchAdminUsers}><input value={userSearch} onChange={e=>setUserSearch(e.target.value)} placeholder="نام یا Telegram ID"/><button className="kf-small-btn">جست‌وجو</button></form>{adminUsers.slice(0,30).map(u=><div className="kf-list-row" key={u.id}><div className="kf-row-main"><b>{u.display_name} · {u.role}</b><small>{u.telegram_user_id} · {u.status}</small></div>{u.role!=="admin"&&<button className="kf-small-btn" disabled={busy} onClick={()=>changeUserStatus(u.id,u.status==="active"?"suspended":"active")}>{u.status==="active"?"تعلیق":"فعال‌سازی"}</button>}</div>)}</section><section className="kf-panel"><h3>مدیریت پروژه‌های کاربران</h3>{adminProjects.slice(0,30).map(p=><div className="kf-list-row" key={p.id}><div className="kf-row-main"><b>{p.title} · {p.display_name}</b><small>{p.project_type} · {p.tier} · {p.status}</small></div><time>{date(p.created_at)}</time>{p.status==="paused"?<button className="kf-small-btn" disabled={busy} onClick={()=>changeAdminProjectStatus(p.id,"draft")}>ادامه</button>:<button className="kf-small-btn" disabled={busy||p.status==="building"||p.status==="archived"} onClick={()=>changeAdminProjectStatus(p.id,"paused")}>توقف</button>}{p.status!=="archived"&&<button className="kf-small-btn kf-danger-btn" disabled={busy||p.status==="building"} onClick={()=>changeAdminProjectStatus(p.id,"archived")}>حذف</button>}</div>)}</section><section className="kf-panel"><h3>گزارش فعالیت اخیر</h3>{adminAudit.slice(0,20).map(a=><div className="kf-list-row" key={a.id}><div className="kf-row-main"><b>{a.action}</b><small>{a.display_name||"سیستم"} · {a.entity_type} · {a.entity_id||""}</small></div><time>{date(a.created_at)}</time></div>)}</section></>}
        <footer className="kf-footer">KingFazl · IDEA FACTORY <span>نسخه زیرساختی اولیه</span></footer>
      </div>
    </section>
    {previewHtml&&<div className="kf-preview-modal"><section className="kf-preview-window"><header><div><b>{previewTitle}</b><small>پیش‌نمایش ایزوله · اعتبار تا {previewExpiry}</small></div><div className="kf-preview-actions"><button className="kf-small-btn" onClick={downloadPreview}>دانلود HTML</button><button className="kf-icon-btn" onClick={()=>setPreviewHtml(null)} aria-label="بستن">×</button></div></header><iframe title={"پیش‌نمایش "+previewTitle} sandbox="" referrerPolicy="no-referrer" srcDoc={previewHtml}/></section></div>}
    <nav className="kf-mobile-dock">{nav.slice(0,5).map(item=><button key={item.id} className={tab===item.id?"active":""} onClick={()=>setTab(item.id)}><item.icon size={18}/><small>{item.label}</small></button>)}{user?.role==="admin"&&<button className={tab==="admin"?"active":""} onClick={()=>{setTab("admin");setNotice("");}}><Shield size={18}/><small>مدیریت</small></button>}</nav>
  </main>;
}
