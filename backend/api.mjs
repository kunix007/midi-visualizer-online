// The site's own backend: session reads, pay routes, export quota, the contact
// form and aggregate analytics events. worker.mjs dispatches every /api path
// here after the platform kit (lib/shipsite-auth.mjs, lib/shipsite-relay.mjs)
// has had its turn. Storage is the site's own D1 (binding DB). The site never
// stores visitors' MIDI files — the tool parses and renders in the browser.
//
// Free-first launch (owner-accounts.md): the site shows no sign-in and no buy
// control, so these routes answer honestly when their capability is not
// connected yet (503 payment_not_connected) and switch on when the owner adds
// keys and the store — the page code never calls /api/pay.
import { WaffoPancake, verifyWebhook } from "@waffo/pancake-ts";

const CONTACT_HOURLY_LIMIT = 5;
const PLAN_FALLBACK = {
  free: { exports_per_month: 0, max_export_minutes: 0 },
  creator: { exports_per_month: 60, max_export_minutes: 20 },
};

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" },
  });
}

// A script caller (QA, the page's own fetch) gets JSON; a top-level browser
// navigation gets redirected, like the platform kit does.
function wantsJson(request) {
  const accept = request.headers.get("Accept") ?? "";
  if (accept.includes("application/json")) return true;
  if (accept.includes("text/html")) return false;
  return request.headers.has("X-Requested-With") || (request.headers.get("Sec-Fetch-Mode") ?? "") === "cors";
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// The sign-in kit writes shipsite_sessions rows keyed by the token's SHA-256
// hex (owner-accounts.md); the site reads them the same way.
async function sessionFor(request, db) {
  const match = /(?:^|;\s*)shipsite_session=([^;]+)/.exec(request.headers.get("Cookie") ?? "");
  if (!match || !db) return null;
  let token = match[1];
  try { token = decodeURIComponent(token); } catch { /* keep raw */ }
  if (token.length < 16) return null;
  const row = await db
    .prepare("SELECT id, user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ? LIMIT 1")
    .bind(await sha256Hex(token))
    .first();
  if (!row) return null;
  if (new Date(`${row.expires_at}`).getTime() <= Date.now()) return null;
  return row;
}

async function paidTierFor(db, email) {
  if (!email) return "free";
  const row = await db
    .prepare("SELECT tier FROM shipsite_pay_orders WHERE email = ? AND status = 'paid' ORDER BY created_at DESC LIMIT 1")
    .bind(email)
    .first();
  return row && row.tier === "creator" ? "creator" : "free";
}

// Keys and price ids follow the environment the Worker runs in
// (wrangler.toml [env.preview] / [env.production]), never which keys are found.
function payConfig(env) {
  const live = env.SHIPSITE_ENVIRONMENT === "production";
  const payPrefix = live ? "PAYMENT_" : "PAYMENT_TEST_";
  const waffoPrefix = live ? "WAFFO_" : "WAFFO_TEST_";
  const merchantId = env[`${payPrefix}MERCHANT_ID`];
  const privateKey = env[`${payPrefix}PRIVATE_KEY`];
  const storeId = env[`${waffoPrefix}STORE_ID`];
  return {
    live,
    mode: live ? "production" : "test",
    merchantId,
    privateKey,
    webhookPublicKey: env[`${payPrefix}WEBHOOK_PUBLIC_KEY`],
    storeId,
    priceId: (tier, period) => env[`${waffoPrefix}PRICE_${String(tier).toUpperCase()}_${String(period).toUpperCase()}`],
    ready: Boolean(merchantId && privateKey && storeId),
  };
}

function clientFor(pay) {
  return new WaffoPancake({
    merchantId: pay.merchantId,
    privateKey: pay.privateKey,
    environment: pay.mode,
    storeId: pay.storeId,
  });
}

async function plansMap(db) {
  try {
    const rows = await db.prepare("SELECT tier, exports_per_month, max_export_minutes FROM shipsite_pay_plans WHERE active = 1").all();
    const plans = {};
    for (const row of rows.results ?? []) {
      plans[row.tier] = { exports_per_month: row.exports_per_month, max_export_minutes: row.max_export_minutes };
    }
    return Object.keys(plans).length ? plans : PLAN_FALLBACK;
  } catch {
    return PLAN_FALLBACK;
  }
}

async function exportsUsed(db, email, month) {
  const row = await db.prepare("SELECT count FROM export_counts WHERE email = ? AND month = ?").bind(email, month).first();
  return row?.count ?? 0;
}

function signOutHeaders() {
  return {
    "Set-Cookie": [
      "shipsite_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
      "shipsite_session_hint=; Path=/; Secure; SameSite=Lax; Max-Age=0",
    ],
  };
}

// ---- contact -------------------------------------------------------------

async function handleContact(request, db) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "invalid_message" }, 400); }
  const email = String(body?.email ?? "").trim();
  const message = String(body?.message ?? "").trim();
  const name = String(body?.name ?? "").trim().slice(0, 200) || null;
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (!emailOk || message.length < 1 || message.length > 5000) return json({ error: "invalid_message" }, 400);
  const ip = request.headers.get("CF-Connecting-IP") ?? "0.0.0.0";
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const recent = await db
    .prepare("SELECT COUNT(*) AS n FROM shipsite_contact_messages WHERE ip = ? AND created_at > ?")
    .bind(ip, hourAgo)
    .first();
  if ((recent?.n ?? 0) >= CONTACT_HOURLY_LIMIT) return json({ error: "rate_limited" }, 429);
  // Platform contract: one row per message, (id "msg_" + 16 hex, path,
  // payload JSON with name, email and message, created_at).
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const id = "msg_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const path = contactPath(request);
  await db
    .prepare("INSERT INTO shipsite_contact_messages (id, path, payload, ip, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(id, path, JSON.stringify({ name, email, message: message.slice(0, 5000) }), ip, new Date().toISOString())
    .run();
  return json({ ok: true });
}

// The JSON body carries no page path; take it from the Referer when it is the
// site's own origin, else assume the contact page.
function contactPath(request) {
  const url = new URL(request.url);
  try {
    const ref = request.headers.get("Referer");
    if (ref) {
      const ru = new URL(ref);
      if (ru.host === url.host && ru.pathname.startsWith("/")) return ru.pathname.slice(0, 512);
    }
  } catch {}
  return "/contact/";
}

// ---- aggregate events ----------------------------------------------------

async function handleEvent(request, env, db, ctx) {
  let body;
  try { body = await request.json(); } catch { return new Response(null, { status: 204 }); }
  const name = String(body?.name ?? "").slice(0, 64);
  if (!name) return new Response(null, { status: 204 });
  const path = String(body?.path ?? "").slice(0, 512);
  const props = body?.props && typeof body.props === "object" && !Array.isArray(body.props) ? { ...body.props } : {};
  const sid = typeof body?.sid === "string" && body.sid.length > 0 && body.sid.length <= 64 ? body.sid : null;
  delete props.attempt_id;
  if (sid === null) delete props.sid; // aggregate events carry no identifiers
  if (env.SHIPSITE_EVENT_VERSION) props.site_version_id = env.SHIPSITE_EVENT_VERSION;
  const insert = db
    .prepare("INSERT INTO shipsite_events (name, path, props, sid, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(name, path, JSON.stringify(props).slice(0, 4096), sid, new Date().toISOString());
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(insert.run());
  else await insert.run();
  return new Response(null, { status: 204 });
}

// ---- auth session --------------------------------------------------------

async function handleMe(request, db) {
  const session = await sessionFor(request, db);
  if (!session) return json({ signed_in: false, email: null, tier: "free" });
  return json({ signed_in: true, email: session.user_email, tier: await paidTierFor(db, session.user_email) });
}

async function handleLogout(request, db) {
  const session = await sessionFor(request, db);
  if (session) {
    await db.prepare("DELETE FROM shipsite_sessions WHERE id = ?").bind(session.id).run();
  }
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json; charset=utf-8", ...signOutHeaders() } });
}

// ---- pay -----------------------------------------------------------------

async function handlePayPlan(request, env, db) {
  const sessionId = new URL(request.url).searchParams.get("session_id");
  if (sessionId) {
    const order = await db
      .prepare("SELECT tier, status FROM shipsite_pay_orders WHERE id = ? LIMIT 1")
      .bind(sessionId)
      .first();
    if (!order) return json({ error: "invalid_order" }, 404);
    return json({ status: order.status, plan: order.status === "paid" ? order.tier : null });
  }
  const plans = await plansMap(db);
  const session = await sessionFor(request, db);
  const freeLimits = plans.free ?? PLAN_FALLBACK.free;
  if (!session) {
    return json({ paid: false, plan: "free", limits: freeLimits, used: { exports: 0, exports_remaining: 0 }, plans });
  }
  const tier = await paidTierFor(db, session.user_email);
  if (tier !== "creator") {
    return json({ paid: false, plan: "free", limits: freeLimits, used: { exports: 0, exports_remaining: 0 }, plans });
  }
  const creatorLimits = plans.creator ?? PLAN_FALLBACK.creator;
  const used = await exportsUsed(db, session.user_email, new Date().toISOString().slice(0, 7));
  const remaining = Math.max(0, (creatorLimits.exports_per_month ?? 60) - used);
  return json({ paid: true, plan: "creator", limits: creatorLimits, used: { exports: used, exports_remaining: remaining }, plans });
}

async function handlePayCheckout(request, env, db) {
  const url = new URL(request.url);
  const tier = (url.searchParams.get("plan") ?? url.searchParams.get("tier") ?? "").trim();
  const period = (url.searchParams.get("period") ?? "monthly").trim();
  const pay = payConfig(env);
  if (!pay.ready) return json({ error: "payment_not_connected" }, 503);
  if (tier !== "creator" || !["monthly", "yearly"].includes(period)) return json({ error: "invalid_plan" }, 400);
  if (!pay.priceId(tier, period)) return json({ error: "payment_not_connected" }, 503);
  const session = await sessionFor(request, db);
  if (!session) {
    if (wantsJson(request)) return json({ error: "sign_in_required" }, 401);
    const back = encodeURIComponent(`${url.pathname}${url.search}`);
    return Response.redirect(new URL(`/api/auth/google/start?return_to=${back}`, url.origin).href, 302);
  }
  const now = new Date().toISOString();
  const orderId = crypto.randomUUID();
  const amountUsd = period === "monthly" ? 5 : 50;
  const metadata = { project: env.SHIPSITE_PROJECT_ID ?? "", tier, period, price_id: pay.priceId(tier, period) };
  await db
    .prepare(
      "INSERT INTO shipsite_pay_orders (id, session_id, email, tier, period, amount_usd, currency, provider, provider_order_id, status, mode, store_id, metadata, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'USD', 'waffo', NULL, 'pending', ?, ?, ?, ?, ?)"
    )
    .bind(orderId, session.id, session.user_email, tier, period, amountUsd, pay.mode, pay.storeId, JSON.stringify(metadata), now, now)
    .run();
  try {
    const checkout = await clientFor(pay).checkout.createSession({
      productId: pay.priceId(tier, period),
      currency: "USD",
      buyerEmail: session.user_email,
      lockBuyerEmail: true,
      successUrl: `${url.origin}/api/pay/return?order=${orderId}`,
      expiresInSeconds: 86_400,
      orderMerchantExternalId: orderId.slice(0, 128),
      metadata: { order_id: orderId, project: String(metadata.project) },
    });
    await db
      .prepare("UPDATE shipsite_pay_orders SET provider_order_id = ?, updated_at = ? WHERE id = ?")
      .bind(checkout.sessionId, new Date().toISOString(), orderId)
      .run();
    return Response.redirect(checkout.checkoutUrl, 302);
  } catch (error) {
    console.error("checkout-create-failed", error?.body ?? error?.message ?? String(error));
    await db
      .prepare("UPDATE shipsite_pay_orders SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'pending'")
      .bind(new Date().toISOString(), orderId)
      .run();
    return json({ error: "provider_error" }, 502);
  }
}

async function handlePayReturn(request, env, db) {
  const url = new URL(request.url);
  const orderId = url.searchParams.get("order");
  if (!orderId) return json({ error: "invalid_order" }, 400);
  const order = await db
    .prepare("SELECT id, tier, status FROM shipsite_pay_orders WHERE id = ? LIMIT 1")
    .bind(orderId)
    .first();
  if (!order) return json({ error: "invalid_order" }, 400);
  const target = new URL("/pricing/", url.origin);
  target.searchParams.set("order", order.id);
  target.searchParams.set("status", order.status);
  return Response.redirect(target.href, 302);
}

async function handlePayPortal(request, env, db) {
  const url = new URL(request.url);
  const pay = payConfig(env);
  const session = await sessionFor(request, db);
  if (!session) {
    if (wantsJson(request)) return json({ error: "sign_in_required" }, 401);
    return Response.redirect(new URL("/api/auth/google/start?return_to=%2Fpricing%2F", url.origin).href, 302);
  }
  if (!pay.ready) return json({ error: "payment_not_connected" }, 503);
  const client = clientFor(pay);
  const link = client.auth?.createPortalLink
    ? await client.auth.createPortalLink({ storeId: pay.storeId, buyerIdentity: session.user_email })
    : await client.auth.issueSessionToken({ storeId: pay.storeId, buyerIdentity: session.user_email });
  return json({
    url: link.url ?? link.portalUrl ?? null,
    customer_session: link.token ?? link.sessionToken ?? null,
    store_id: pay.storeId,
  });
}

// Signature is verified before any read or write: a refused signature answers
// 400 and touches nothing (backend contract, acceptance test 1).
async function handlePayWebhook(request, env, db) {
  const raw = await request.text();
  const signature = request.headers.get("X-Waffo-Signature") ?? request.headers.get("x-waffo-signature") ?? "";
  const pay = payConfig(env);
  let event;
  try {
    const options = pay.webhookPublicKey
      ? { publicKey: pay.webhookPublicKey }
      : pay.merchantId
        ? { environment: pay.mode }
        : {};
    event = verifyWebhook(raw, signature, options);
  } catch (error) {
    console.warn("webhook-refused", error?.message ?? String(error));
    return json({ error: "bad_signature" }, 400);
  }
  const type = String(event?.type ?? "");
  const data = event?.data ?? {};
  const orderId = data?.metadata?.order_id ?? data?.orderId ?? data?.sessionId ?? null;
  if (!orderId || !db) return json({ received: true });
  const order = await db
    .prepare("SELECT id, tier, period, status, provider, store_id FROM shipsite_pay_orders WHERE provider_order_id = ? OR id = ? LIMIT 1")
    .bind(String(orderId), String(data?.metadata?.order_id ?? ""))
    .first();
  if (!order || order.provider !== "waffo" || order.store_id !== pay.storeId) {
    return json({ received: true, matched: false }); // foreign store or project: acknowledge, no effect
  }
  const lower = type.toLowerCase();
  const now = new Date().toISOString();
  if (/(completed|succeeded|paid)/.test(lower)) {
    await db
      .prepare("UPDATE shipsite_pay_orders SET status = 'paid', updated_at = ? WHERE id = ? AND status != 'paid'")
      .bind(now, order.id)
      .run();
    return json({ received: true, order: order.id, status: "paid" });
  }
  if (/refund/.test(lower)) {
    await db
      .prepare("UPDATE shipsite_pay_orders SET status = 'refunded', updated_at = ? WHERE id = ? AND status != 'refunded'")
      .bind(now, order.id)
      .run();
    return json({ received: true, order: order.id, status: "refunded" });
  }
  if (/(cancel|expire|fail)/.test(lower)) {
    await db
      .prepare("UPDATE shipsite_pay_orders SET status = 'canceled', updated_at = ? WHERE id = ? AND status = 'pending'")
      .bind(now, order.id)
      .run();
    return json({ received: true, order: order.id, status: order.status });
  }
  return json({ received: true });
}

// ---- export quota --------------------------------------------------------

async function handleExportRecord(request, db) {
  const session = await sessionFor(request, db);
  const tier = session ? await paidTierFor(db, session.user_email) : "free";
  if (!session || tier !== "creator") return json({ error: "sign_in_required" }, 401);
  const plan = await db
    .prepare("SELECT exports_per_month FROM shipsite_pay_plans WHERE tier = 'creator' AND active = 1")
    .first();
  const limit = plan?.exports_per_month ?? 60;
  const month = new Date().toISOString().slice(0, 7);
  const used = await exportsUsed(db, session.user_email, month);
  if (used >= limit) {
    return json({ error: "quota_exceeded", detail: `${limit} exports this month reached` }, 429);
  }
  await db
    .prepare(
      "INSERT INTO export_counts (email, month, count) VALUES (?, ?, 1) ON CONFLICT (email, month) DO UPDATE SET count = count + 1"
    )
    .bind(session.user_email, month)
    .run();
  return json({ recorded: true, exports_remaining: limit - used - 1, month });
}

// ---- dispatcher ----------------------------------------------------------

export async function routeSiteApi(request, env, ctx) {
  const path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
  const db = env.DB;
  try {
    if (path === "/api/_site/contact" && request.method === "POST") return await handleContact(request, db);
    if (path === "/api/_site/events" && request.method === "POST") return await handleEvent(request, env, db, ctx);
    if (path === "/api/exports/record" && request.method === "POST") return await handleExportRecord(request, db);
    if (path === "/api/auth/me" && request.method === "GET") return await handleMe(request, db);
    if (path === "/api/auth/logout" && request.method === "POST") return await handleLogout(request, db);
    if (path === "/api/pay/plan" && request.method === "GET") return await handlePayPlan(request, env, db);
    if (path === "/api/pay/checkout" && request.method === "GET") return await handlePayCheckout(request, env, db);
    if (path === "/api/pay/return" && request.method === "GET") return await handlePayReturn(request, env, db);
    if (path === "/api/pay/webhook" && request.method === "POST") return await handlePayWebhook(request, env, db);
    if (path === "/api/pay/portal" && request.method === "GET") return await handlePayPortal(request, env, db);
    if (path === "/api/auth/config" && request.method === "GET") return json({ sign_in_ready: false, unified_broker: true });
    return json({ error: "not_found" }, 404);
  } catch (error) {
    console.error("api-error", path, error?.message ?? String(error));
    return json({ error: "server_error" }, 500);
  }
}
