/**
 * One-time helper: create the Strava push subscription for this app.
 *
 * Protected by CRON_SECRET because it uses the app's client secret. The Strava
 * API allows one push subscription per application; this returns the existing
 * one if it already points at this project's strava-webhook function.
 *
 * Deploy with verify_jwt = false; call with x-cron-secret.
 */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const CLIENT_ID = Deno.env.get("STRAVA_CLIENT_ID")!;
const CLIENT_SECRET = Deno.env.get("STRAVA_CLIENT_SECRET")!;
const VERIFY_TOKEN = Deno.env.get("STRAVA_WEBHOOK_VERIFY_TOKEN")!;
const CRON_SECRET = Deno.env.get("CRON_SECRET")!;

const CALLBACK = `${SUPABASE_URL}/functions/v1/strava-webhook`;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.headers.get("x-cron-secret") !== CRON_SECRET || !CRON_SECRET) {
    return json({ error: "forbidden" }, 403);
  }

  const listUrl =
    "https://www.strava.com/api/v3/push_subscriptions" +
    `?client_id=${encodeURIComponent(CLIENT_ID)}` +
    `&client_secret=${encodeURIComponent(CLIENT_SECRET)}`;

  let existing: unknown = null;
  const listRes = await fetch(listUrl);
  if (listRes.ok) {
    existing = await listRes.json();
  } else if (listRes.status !== 404) {
    return json(
      { error: "list_failed", status: listRes.status, body: await listRes.text() },
      502,
    );
  }

  const subscriptions = Array.isArray(existing)
    ? existing
    : existing
      ? [existing]
      : [];

  const match = subscriptions.find(
    (item: Record<string, unknown>) => item.callback_url === CALLBACK,
  );
  if (match) {
    return json({ ok: true, created: false, subscription: match });
  }

  if (subscriptions.length > 0) {
    return json(
      {
        ok: false,
        error: "different_subscription_exists",
        callback: CALLBACK,
        existing: subscriptions,
      },
      409,
    );
  }

  const createRes = await fetch(
    "https://www.strava.com/api/v3/push_subscriptions",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        callback_url: CALLBACK,
        verify_token: VERIFY_TOKEN,
      }),
    },
  );

  if (!createRes.ok) {
    return json(
      {
        ok: false,
        error: "create_failed",
        status: createRes.status,
        body: await createRes.text(),
        callback: CALLBACK,
      },
      502,
    );
  }

  return json({
    ok: true,
    created: true,
    callback: CALLBACK,
    subscription: await createRes.json(),
  });
});
