// إشعار ويب لصاحب متجر عطارة نور الرحمن لما طلب جديد ينزل.
// المفاتيح من أسرار المشروع: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "mailto:owner@example.com";
const SCHEMA = "nour";
const PANEL_URL = Deno.env.get("PANEL_URL") ?? "";

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

const money = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });

async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      "Accept-Profile": SCHEMA,
      "Content-Profile": SCHEMA,
      ...(init.headers ?? {}),
    },
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`REST ${r.status}: ${t}`);
  return t ? JSON.parse(t) : null;
}

type Sub = { id: string; endpoint: string; p256dh: string; auth: string };

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  const body = await req.json().catch(() => ({} as any));
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) return json({ ok: true, skipped: "vapid_not_configured" });
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);

  let payload: Record<string, unknown>;
  let orderId: string | null = null;

  if (body?.test) {
    payload = {
      title: "إشعار تجريبي · عطارة نور الرحمن",
      body: "الإشعارات شغالة على الجهاز ده. هتلاقي هنا كل طلب جديد.",
      url: PANEL_URL || undefined,
      tag: "nour-test",
    };
  } else {
    orderId = body?.record?.id ?? body?.order_id ?? null;
    if (!orderId) return json({ ok: false, error: "no_order_id" }, 400);
    const rows = await rest(`orders?id=eq.${orderId}&select=code,customer_name,phone,total,pushed_at`);
    const order = rows?.[0];
    if (!order) return json({ ok: false, error: "order_not_found" }, 404);
    if (order.pushed_at) return json({ ok: true, skipped: "already_pushed" });
    payload = {
      title: `طلب جديد ${order.code}`,
      body: `${order.customer_name} · ${money(order.total)} ج.م`,
      url: PANEL_URL || undefined,
      tag: `order-${orderId}`,
    };
  }

  const subs = (await rest("push_subscriptions?select=id,endpoint,p256dh,auth")) as Sub[];
  let sent = 0, pruned = 0, failed = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
      );
      sent++;
    } catch (e) {
      const code = (e as any)?.statusCode;
      if (code === 404 || code === 410) {
        try { await rest(`push_subscriptions?id=eq.${s.id}`, { method: "DELETE" }); pruned++; }
        catch { failed++; }
      } else { failed++; console.error("push failed", code, (e as Error)?.message); }
    }
  }

  if (orderId && sent > 0) {
    try {
      await rest(`orders?id=eq.${orderId}`, {
        method: "PATCH",
        body: JSON.stringify({ pushed_at: new Date().toISOString() }),
        headers: { Prefer: "return=minimal" },
      });
    } catch { /* الإشعار اتبعت خلاص */ }
  }
  return json({ ok: true, sent, pruned, failed, subscriptions: (subs ?? []).length });
});
