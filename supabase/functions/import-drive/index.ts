import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const ID = /^[A-Za-z0-9_-]{10,80}$/;

async function thumb(id: string, w: number) {
  const r = await fetch(`https://drive.google.com/thumbnail?id=${id}&sz=w${w}`, { redirect: "follow" });
  const ct = r.headers.get("content-type") || "";
  if (!r.ok || !ct.startsWith("image/")) return `fail ${r.status}`;
  const buf = new Uint8Array(await r.arrayBuffer());
  const path = `drive/${w}/${id}.jpg`;
  const { error } = await sb.storage.from("zone-photos").upload(path, buf, { contentType: "image/jpeg", upsert: true });
  return error ? `upload ${error.message}` : path;
}

async function listFolder(fid: string) {
  const r = await fetch(`https://drive.google.com/embeddedfolderview?id=${fid}`);
  const html = await r.text();
  const ids = [...new Set([...html.matchAll(/\/file\/d\/([A-Za-z0-9_-]{10,80})/g)].map(m => m[1]))];
  return ids;
}

Deno.serve(async (req) => {
  try {
    const { pin, ids, folders, per, size } = await req.json();
    const { data: ok } = await sb.rpc("admin_check", { pin });
    if (!ok) return new Response(JSON.stringify({ error: "bad pin" }), { status: 403 });
    const w = Math.min(Math.max(parseInt(size) || 1600, 200), 2000);
    const out: Record<string, unknown> = {};
    if (folders) {
      const n = Math.min(Math.max(parseInt(per) || 4, 1), 8);
      await Promise.all((folders as string[]).slice(0, 8).map(async (f) => {
        if (!ID.test(f)) { out[f] = "bad id"; return; }
        try {
          const all = await listFolder(f);
          const pick = all.length <= n ? all : Array.from({ length: n }, (_, i) => all[Math.floor((i + 0.5) * all.length / n)]);
          const res: string[] = [];
          for (const id of pick) res.push(await thumb(id, w));
          out[f] = { total: all.length, files: res };
        } catch (e) { out[f] = `err ${e}`; }
      }));
    } else {
      for (const id of (ids || []).slice(0, 25)) {
        if (!ID.test(id)) { out[id] = "bad id"; continue; }
        try { out[id] = await thumb(id, w); } catch (e) { out[id] = `err ${e}`; }
      }
    }
    return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 400 });
  }
});
