import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// Called daily at 12:00 Asia/Bangkok by pg_cron (header x-cron-key).
// Body {"test":"<name>"} (with key) sends a test to that name's phones now.
// Body {"ep":"<endpoint>"} (no key) sends a test to that one phone only.
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const key = req.headers.get("x-cron-key") || "";
    let body: { test?: string; ep?: string } = {};
    try { body = await req.json(); } catch (_) { /* empty */ }
    const isTest = !!body.ep || !!body.test;
    const { data, error } = body.ep && !key
      ? await sb.rpc("push_one", { ep: body.ep })
      : await sb.rpc("push_job", { key, only_name: body.test ?? null });
    if (error) return out({ error: error.message }, 403);
    webpush.setVapidDetails("https://iron000.github.io/elemental-photographers/", data.pub, data.priv);
    const dead: string[] = [];
    let sent = 0;
    for (const s of data.subs as { endpoint: string; p256dh: string; auth: string; name: string; team: string[] | null }[]) {
      const team = (s.team || []).filter((n) => n !== s.name);
      const payload = JSON.stringify({
        title: isTest ? "ทดสอบแจ้งเตือน ✓" : "วันนี้คุณมีคิวถ่ายงาน 📸",
        body: isTest ? `${s.name} · แจ้งเตือนใช้งานได้แล้ว ระบบจะเตือนตอน 12.00 น. ในวันที่คุณมีคิว`
          : `${s.name} · The Elemental เปิดไฟ 18.00–22.00 น.` + (team.length ? `\nทีมวันนี้: ${team.join(", ")}` : ""),
        url: "./#schedule",
      });
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600, urgency: "high" });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(s.endpoint);
      }
    }
    if (dead.length) await sb.rpc("push_drop", { eps: dead });
    return out({ date: data.date, subs: data.subs.length, sent, dropped: dead.length });
  } catch (e) {
    return out({ error: String(e) }, 500);
  }
});
