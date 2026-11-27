import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { ShieldCheck, LogOut, RefreshCw, Download, LockKeyhole } from "lucide-react";
import { AreaChart, Area, ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { ThemeToggle } from "@/components/deepsentry/ThemeToggle";

type ActivityRow = { created_at: string; event: string; media: string | null; verdict: string | null; manipulation: string | null; agreement: string | null; processing_ms: number | null; country: string | null; device: string | null };
type Stats = { views:number; sessions:number; scans:number; fake:number; real:number; failed:number; inconclusive:number; averageMs:number; prints:number; reports:number; daily:{day:string;views:number;scans:number}[]; breakdowns:Record<string,Record<string,number>>; recent:ActivityRow[]; trackingEnabled:boolean };
export const Route = createFileRoute("/admin")({
  head: () => ({meta:[{title:"DeepSentry Admin"},{name:"robots",content:"noindex,nofollow"}]}),
  component: Admin,
});
const action = "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50";
const readable = (value: string) => value.replaceAll("_"," ");
function Admin() {
  const [token,setToken] = useState("");
  const [data,setData] = useState<Stats|null>(null);
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [days,setDays] = useState(7);
  async function load(auth:string,range:number) {
    const response = await fetch("/api/admin-stats?days="+range,{headers:{Authorization:"Bearer "+auth},cache:"no-store"});
    const body = await response.json();
    if (!response.ok) {
      setData(null);
      if (response.status===401) setToken("");
      throw new Error(body.error || "Dashboard unavailable");
    }
    setData(body);
  }
  async function login(event:FormEvent) {
    event.preventDefault();setBusy(true);setError("");
    try {
      const response = await fetch("/api/admin-stats",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password}),cache:"no-store"});
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Sign-in failed");
      setToken(body.token);setPassword("");await load(body.token,days);
    } catch(e) {setError(e instanceof Error ? e.message : "Sign-in unavailable");}
    finally {setBusy(false);setPassword("");}
  }
  async function refresh(range=days) {
    setBusy(true);setError("");setDays(range);setData(null);
    try {await load(token,range);}catch(e){setError(e instanceof Error?e.message:"Dashboard unavailable");}finally{setBusy(false);}
  }
  function exportCsv() {
    if (!data) return;
    const fields: (keyof ActivityRow)[] = ["created_at","event","media","verdict","manipulation","agreement","processing_ms","country","device"];
    const escape = (value:unknown) => '"' + String(value??"").replace(/"/g,'""') + '"';
    const csv = [fields.join(","),...data.recent.map(row=>fields.map(key=>escape(row[key])).join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const link = document.createElement("a");link.href=url;link.download="deepsentry-recent-activity.csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const cards = data ? [["Page views",data.views],["Tab sessions",data.sessions],["Scan attempts",data.scans],["Suspected fakes",data.fake],["Real predictions",data.real],["Failed scans",data.failed],["Inconclusive",data.inconclusive],["Mean successful scan",data.scans-data.failed-data.inconclusive>0?(data.averageMs/1000).toFixed(1)+" s":"—"],["Print requests",data.prints],["Cybercrime link clicks",data.reports]] : [];
  return <div className="min-h-screen bg-background">
    <header className="border-b border-border bg-card"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
      <div className="flex items-center gap-3"><ShieldCheck className="size-6 text-primary"/><div><h1 className="text-xl font-semibold">DeepSentry Admin</h1><p className="text-xs text-muted-foreground">Private activity overview</p></div></div>
      <div className="flex items-center gap-2"><ThemeToggle/><a href="/" className={action}>Public site</a>{token&&<button className={action} onClick={()=>{setToken("");setData(null);setError("");setPassword("");}} disabled={busy}><LogOut className="size-4"/>Sign out</button>}</div>
    </div></header>
    {!token?<main className="mx-auto max-w-md px-4 py-16"><form onSubmit={login} className="panel space-y-5 p-6">
      <LockKeyhole className="size-8 text-primary"/><h2 className="text-2xl font-semibold">Administrator sign-in</h2><p className="text-sm text-muted-foreground">Access is restricted to the configured administrator account.</p>
      <label className="block space-y-2 text-sm">Email<input className="block w-full rounded-lg border border-border bg-background p-3" type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required/></label>
      <label className="block space-y-2 text-sm">Password<input className="block w-full rounded-lg border border-border bg-background p-3" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/></label>
      {error&&<p role="alert" className="text-sm text-fake">{error}</p>}
      <button className="w-full rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-50" disabled={busy}>{busy?"Signing in…":"Sign in"}</button>
    </form></main>:<main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-semibold">Activity overview</h2><div className="flex flex-wrap gap-2"><select aria-label="Date range" className={action} value={days} disabled={busy} onChange={e=>void refresh(Number(e.target.value))}><option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select><button className={action} disabled={busy} onClick={()=>void refresh()}><RefreshCw className="size-4"/>Refresh</button><button className={action} disabled={!data||busy} onClick={exportCsv}><Download className="size-4"/>Recent CSV</button></div></div>
      {error&&<p role="alert" className="panel p-4 text-fake">{error}</p>}
      {busy&&<p className="text-muted-foreground">Loading activity…</p>}
      {data&&<>
        {!data.trackingEnabled&&<p className="panel p-4 text-warn">Tracking is disabled. Enable it only after database setup and privacy review.</p>}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{cards.map(([label,value])=><div key={label} className="panel p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p></div>)}</div>
        <div className="panel p-5"><h3 className="font-semibold">Traffic and scan activity (UTC)</h3>{data.daily.length?<div className="mt-4 h-64"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.daily}><CartesianGrid stroke="var(--border)" strokeDasharray="4 4"/><XAxis dataKey="day" tick={{fontSize:10}}/><YAxis allowDecimals={false} tick={{fontSize:10}}/><Tooltip/><Area type="monotone" dataKey="views" name="Page views" stroke="#00c9b7" fill="#00c9b7" fillOpacity={0.15}/><Area type="monotone" dataKey="scans" name="Scan attempts" stroke="#38bdf8" fill="#38bdf8" fillOpacity={0.12}/></AreaChart></ResponsiveContainer></div>:<p className="mt-4 text-sm text-muted-foreground">No recorded activity for this period.</p>}</div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{Object.entries(data.breakdowns).map(([group,values])=><div className="panel p-5" key={group}><h3 className="font-semibold capitalize">{readable(group)}</h3>{Object.entries(values).sort((a,b)=>b[1]-a[1]).map(([label,value])=><div key={label} className="mt-3 flex justify-between gap-2 text-sm"><span className="capitalize text-muted-foreground">{readable(label)}</span><span>{value}</span></div>)}{!Object.keys(values).length&&<p className="mt-3 text-sm text-muted-foreground">No records</p>}</div>)}</div>
        <div className="panel p-5"><h3 className="font-semibold">Recent activity (up to 100 records)</h3><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border">{["Time","Event","Media","Verdict","Country","Device"].map(h=><th key={h} className="p-2 text-xs text-muted-foreground">{h}</th>)}</tr></thead><tbody>{data.recent.map((row,i)=><tr key={i} className="border-b border-border/50"><td className="whitespace-nowrap p-2">{new Date(row.created_at).toLocaleString()}</td><td className="p-2">{readable(row.event)}</td><td className="p-2">{row.media||"—"}</td><td className="p-2">{row.verdict||"—"}</td><td className="p-2">{row.country||"—"}</td><td className="p-2">{row.device||"—"}</td></tr>)}</tbody></table>{!data.recent.length&&<p className="p-3 text-muted-foreground">No recorded events.</p>}</div></div>
        <p className="text-xs text-muted-foreground">Counts are anonymous browser-reported activity, not verified unique people; blocked requests, bots and offline visits can affect totals. No uploaded media, names, IP addresses or file fingerprints are stored here. Model classifications are not proof of authenticity.</p>
      </>}
    </main>}
  </div>;
}
