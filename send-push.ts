// Supabase Edge Function: send-push
// Called by the database when someone gets a DM / notification. Sends a Web Push to each of that person's devices.
// Deploy with "Verify JWT" turned OFF (it checks its own secret instead).
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
let cfg: Record<string, string> | null = null;

async function config() {
  if (cfg) return cfg;
  const { data, error } = await db.from("push_config").select("key,value");
  if (error) throw error;
  const c = Object.fromEntries((data ?? []).map((r: { key: string; value: string }) => [r.key, r.value]));
  webpush.setVapidDetails(c.subject ?? "mailto:noreply@example.com", c.vapid_public, c.vapid_private);
  cfg = c;
  return c;
}

Deno.serve(async (req) => {
  try {
    const c = await config();
    if (req.headers.get("x-push-secret") !== c.secret) return new Response("forbidden", { status: 403 });

    const { user_id, title, body, tag, sender } = await req.json();
    const { data: subs, error } = await db
      .from("push_subscriptions").select("endpoint,p256dh,auth_key").eq("user_id", user_id);
    if (error) throw error;

    const payload = JSON.stringify({ title, body, tag, data: { sender } });
    let sent = 0;
    await Promise.all((subs ?? []).map(async (s: { endpoint: string; p256dh: string; auth_key: string }) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_key } },
          payload,
          { TTL: 86400, urgency: "high" },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      }
    }));
    return new Response(JSON.stringify({ sent }), { headers: { "content-type": "application/json" } });
  } catch (e) {
    return new Response(String((e as Error).message ?? e), { status: 500 });
  }
});
