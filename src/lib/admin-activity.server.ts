import { z } from "zod";
const categories = {
  media: z.enum(["image","video","audio"]),
  verdict: z.enum(["real","fake","failed","inconclusive"]),
  manipulation: z.enum(["authentic","visual","audio","audiovisual","visual_only","audio_only","unknown"]),
  agreement: z.enum(["agreement","disagreement","not_applicable","inconclusive"]),
  processing_ms: z.number().int().min(0).max(600000),
  source: z.enum(["direct","search","social","internal","other"]),
};
export const activitySchema = z.discriminatedUnion("event", [
  z.object({event: z.literal("page_view"), source: categories.source, sessionStart: z.boolean()}).strict(),
  z.object({event: z.literal("scan"), media: categories.media, verdict: categories.verdict, manipulation: categories.manipulation, agreement: categories.agreement, processing_ms: categories.processing_ms}).strict(),
  z.object({event: z.literal("print_request")}).strict(),
  z.object({event: z.literal("report_click")}).strict(),
]);
function config() {
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const admin = process.env.DEEPSENTRY_ADMIN_USER_ID;
  if (!url || !anon || !service || !admin) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) return null;
    return { url: parsed.origin, anon, service, admin };
  } catch { return null; }
}
export function analyticsEnabled() {
  return process.env.DEEPSENTRY_ANALYTICS_ENABLED === "true" && !!config();
}
function serviceHeaders(key: string) {
  return { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" };
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}
function visitorInfo(request: Request) {
  const ua = request.headers.get("user-agent") || "";
  const device = !ua ? "unknown" : /iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? "tablet" : /Mobile|iPhone|Android/i.test(ua) ? "mobile" : "desktop";
  const browser = /Edg\//i.test(ua) ? "Edge" : /Firefox|FxiOS/i.test(ua) ? "Firefox" : /Chrome|CriOS/i.test(ua) ? "Chrome" : /Safari/i.test(ua) ? "Safari" : "Other";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "Other";
  const raw = request.headers.get("x-vercel-ip-country") || "";
  return { device, browser, os, country: /^[A-Z]{2}$/.test(raw) ? raw : undefined };
}
export async function recordActivity(data: z.infer<typeof activitySchema>, request: Request) {
  const c = config();
  if (!c || !analyticsEnabled()) return;
  let events: object[] = [data];
  if (data.event === "page_view") {
    const event = { event: data.event, source: data.source, ...visitorInfo(request) };
    events = data.sessionStart ? [event, { ...event, event: "session_start" }] : [event];
  }
  try {
    const response = await fetch(c.url + "/rest/v1/deepsentry_activity", {
      method: "POST", headers: { ...serviceHeaders(c.service), Prefer: "return=minimal" },
      body: JSON.stringify(events), signal: AbortSignal.timeout(1500), redirect: "error",
    });
    if (!response.ok) console.warn("DeepSentry activity write failed", response.status);
  } catch { console.warn("DeepSentry activity storage unavailable"); }
}
export async function adminLogin(email: string, password: string) {
  const c = config();
  if (!c) return { status: 503, body: { error: "Admin setup is incomplete." } };
  const response = await fetch(c.url + "/auth/v1/token?grant_type=password", {
    method: "POST", headers: { apikey: c.anon, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }), signal: AbortSignal.timeout(8000), redirect: "error",
  });
  if (!response.ok) return { status: response.status === 429 ? 429 : 401, body: { error: "Sign-in failed." } };
  const data = await response.json();
  if (data.user?.id !== c.admin || typeof data.access_token !== "string") return { status: 401, body: { error: "Sign-in failed." } };
  return { status: 200, body: { token: data.access_token } };
}
export async function adminStats(token: string, days: number) {
  const c = config();
  if (!c) return { status: 503, body: { error: "Admin setup is incomplete." } };
  if (!token || token.length > 8192) return { status: 401, body: { error: "Sign in first." } };
  const auth = await fetch(c.url + "/auth/v1/user", {
    headers: { apikey: c.anon, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(8000), redirect: "error",
  });
  if (!auth.ok || (await auth.json()).id !== c.admin) return { status: 401, body: { error: "Session expired or access denied." } };
  const response = await fetch(c.url + "/rest/v1/rpc/deepsentry_admin_stats", {
    method: "POST", headers: serviceHeaders(c.service), body: JSON.stringify({ p_days: days }),
    signal: AbortSignal.timeout(8000), redirect: "error",
  });
  if (!response.ok) return { status: 503, body: { error: "Activity database is not ready." } };
  return { status: 200, body: { ...await response.json(), trackingEnabled: analyticsEnabled() } };
}
