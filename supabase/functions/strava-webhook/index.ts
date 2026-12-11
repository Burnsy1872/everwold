/**
 * Strava push subscription endpoint.
 *
 * GET  — subscription validation (hub.challenge).
 * POST — deauthorisation and activity events.
 *
 * Strava expects a fast 200, so activity work is handed to waitUntil.
 *
 * Deploy with verify_jwt = false: Strava cannot send a Supabase token.
 */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CLIENT_ID = Deno.env.get("STRAVA_CLIENT_ID")!;
const CLIENT_SECRET = Deno.env.get("STRAVA_CLIENT_SECRET")!;
const VERIFY_TOKEN = Deno.env.get("STRAVA_WEBHOOK_VERIFY_TOKEN") ?? "";

const svc = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

function sportFor(type: string): string {
  const t = (type ?? "").toLowerCase();
  if (["run", "trailrun", "virtualrun", "walk", "hike"].includes(t)) return "foot";
  if (
    [
      "ride",
      "virtualride",
      "ebikeride",
      "mountainbikeride",
      "gravelride",
      "handcycle",
      "velomobile",
    ].includes(t)
  ) {
    return "wheel";
  }
  return "other";
}

type Tokens = {
  user_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
};

async function tokensFor(userId: string): Promise<Tokens | null> {
  const rows = await fetch(
    `${SUPABASE_URL}/rest/v1/strava_tokens?user_id=eq.${userId}&select=*`,
    { headers: svc },
  ).then((r) => r.json());

  if (!Array.isArray(rows) || rows.length === 0) return null;
  let tokens = rows[0] as Tokens;
  if (tokens.expires_at - 120 > Math.floor(Date.now() / 1000)) return tokens;

  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    }),
  });
  if (!res.ok) return null;

  const next = await res.json();
  tokens = {
    ...tokens,
    access_token: next.access_token,
    refresh_token: next.refresh_token,
    expires_at: next.expires_at,
  };

  await fetch(`${SUPABASE_URL}/rest/v1/strava_tokens?user_id=eq.${userId}`, {
    method: "PATCH",
    headers: svc,
    body: JSON.stringify({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: tokens.expires_at,
      updated_at: new Date().toISOString(),
    }),
  });

  return tokens;
}

async function journeyFor(userId: string): Promise<string | null> {
  const rows = await fetch(
    `${SUPABASE_URL}/rest/v1/journeys?user_id=eq.${userId}&theme=eq.everwold&select=id`,
    { headers: svc },
  ).then((r) => r.json());
  return Array.isArray(rows) ? rows[0]?.id ?? null : null;
}

async function handleActivity(event: Record<string, any>): Promise<void> {
  const links = await fetch(
    `${SUPABASE_URL}/rest/v1/strava_links?athlete_id=eq.${event.owner_id}` +
      `&deauthorized_at=is.null&select=user_id`,
    { headers: svc },
  ).then((r) => r.json());

  const userId = Array.isArray(links) ? links[0]?.user_id : null;
  if (!userId) return;

  if (event.aspect_type === "delete") {
    await fetch(`${SUPABASE_URL}/rest/v1/activities?id=eq.${event.object_id}`, {
      method: "DELETE",
      headers: svc,
    });
    return;
  }

  if (event.aspect_type !== "create" && event.aspect_type !== "update") return;

  const tokens = await tokensFor(userId);
  if (!tokens) return;

  const res = await fetch(
    `https://www.strava.com/api/v3/activities/${event.object_id}`,
    { headers: { Authorization: `Bearer ${tokens.access_token}` } },
  );
  if (!res.ok) return;

  const journeyId = await journeyFor(userId);
  if (!journeyId) return;

  const a = await res.json();
  await fetch(`${SUPABASE_URL}/rest/v1/activities?on_conflict=id`, {
    method: "POST",
    headers: { ...svc, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      id: a.id,
      user_id: userId,
      journey_id: journeyId,
      occurred_on: String(a.start_date_local ?? a.start_date).slice(0, 10),
      sport: sportFor(String(a.sport_type ?? a.type ?? "")),
      type: String(a.sport_type ?? a.type ?? ""),
      name: String(a.name ?? ""),
      distance_m: Math.round(Number(a.distance ?? 0)),
      moving_s: Number(a.moving_time ?? 0),
      ascent_m: Math.round(Number(a.total_elevation_gain ?? 0)),
    }),
  });

  await fetch(`${SUPABASE_URL}/rest/v1/strava_links?user_id=eq.${userId}`, {
    method: "PATCH",
    headers: svc,
    body: JSON.stringify({ last_sync_at: new Date().toISOString() }),
  });
}

async function handleDeauthorize(event: Record<string, any>): Promise<void> {
  const links = await fetch(
    `${SUPABASE_URL}/rest/v1/strava_links?athlete_id=eq.${event.object_id}&select=user_id,connected_at`,
    { headers: svc },
  ).then((r) => r.json());

  const eventTime = Number(event.event_time ?? 0);

  for (const link of Array.isArray(links) ? links : []) {
    const connectedAt = link.connected_at
      ? Date.parse(link.connected_at) / 1000
      : 0;

    // A deauthorisation event can arrive after the athlete has already
    // reconnected. Ignore events older than the current connection.
    if (eventTime && connectedAt && eventTime < connectedAt) {
      continue;
    }

    await fetch(`${SUPABASE_URL}/rest/v1/strava_links?user_id=eq.${link.user_id}`, {
      method: "PATCH",
      headers: svc,
      body: JSON.stringify({ deauthorized_at: new Date().toISOString() }),
    });
    await fetch(`${SUPABASE_URL}/rest/v1/strava_tokens?user_id=eq.${link.user_id}`, {
      method: "DELETE",
      headers: svc,
    });
  }
}

Deno.serve(async (req) => {
  if (req.method === "GET") {
    const params = new URL(req.url).searchParams;
    if (
      params.get("hub.mode") === "subscribe" &&
      params.get("hub.verify_token") === VERIFY_TOKEN
    ) {
      return json({ "hub.challenge": params.get("hub.challenge") });
    }
    return new Response("forbidden", { status: 403 });
  }

  let event: Record<string, any>;
  try {
    event = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  if (
    event.object_type === "athlete" &&
    event.updates?.authorized === "false"
  ) {
    await handleDeauthorize(event);
    return json({ ok: true });
  }

  if (event.object_type === "activity") {
    // Strava wants a fast response; finish the fetch in the background.
    // @ts-ignore EdgeRuntime is provided by the Supabase runtime.
    EdgeRuntime.waitUntil(handleActivity(event));
  }

  return json({ ok: true });
});
