/**
 * Daily sync for every linked athlete.
 *
 * Called by a scheduled Postgres job (pg_cron + pg_net) with a shared secret
 * header, so it never runs from a browser and needs no user session.
 *
 * Deploy with verify_jwt = false; the CRON_SECRET header is the gate.
 */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CLIENT_ID = Deno.env.get("STRAVA_CLIENT_ID")!;
const CLIENT_SECRET = Deno.env.get("STRAVA_CLIENT_SECRET")!;
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";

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

async function refresh(tokens: Tokens): Promise<Tokens | null> {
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

  if (!res.ok) {
    console.error("refresh failed", tokens.user_id, res.status);
    return null;
  }

  const next = await res.json();
  const updated: Tokens = {
    ...tokens,
    access_token: next.access_token,
    refresh_token: next.refresh_token,
    expires_at: next.expires_at,
  };

  await fetch(`${SUPABASE_URL}/rest/v1/strava_tokens?user_id=eq.${tokens.user_id}`, {
    method: "PATCH",
    headers: svc,
    body: JSON.stringify({
      access_token: updated.access_token,
      refresh_token: updated.refresh_token,
      expires_at: updated.expires_at,
      updated_at: new Date().toISOString(),
    }),
  });

  return updated;
}

async function journeyFor(userId: string): Promise<string | null> {
  const rows = await fetch(
    `${SUPABASE_URL}/rest/v1/journeys?user_id=eq.${userId}&theme=eq.everwold&select=id`,
    { headers: svc },
  ).then((r) => r.json());
  return Array.isArray(rows) ? rows[0]?.id ?? null : null;
}

async function syncUser(userId: string): Promise<number> {
  const rows = await fetch(
    `${SUPABASE_URL}/rest/v1/strava_tokens?user_id=eq.${userId}&select=*`,
    { headers: svc },
  ).then((r) => r.json());

  if (!Array.isArray(rows) || rows.length === 0) return 0;

  const journeyId = await journeyFor(userId);
  if (!journeyId) return 0;

  let tokens = rows[0] as Tokens;
  if (tokens.expires_at - 120 <= Math.floor(Date.now() / 1000)) {
    const renewed = await refresh(tokens);
    if (!renewed) return 0;
    tokens = renewed;
  }

  const after = Math.floor(Date.now() / 1000) - 365 * 86400;
  let synced = 0;

  for (let page = 1; page <= 5; page++) {
    const batch = await fetch(
      `https://www.strava.com/api/v3/athlete/activities?after=${after}&per_page=100&page=${page}`,
      { headers: { Authorization: `Bearer ${tokens.access_token}` } },
    );

    if (!batch.ok) {
      console.error("activities failed", userId, batch.status);
      break;
    }

    const activities = await batch.json();
    if (!Array.isArray(activities) || activities.length === 0) break;

    const mapped = activities.map((a: Record<string, unknown>) => ({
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
    }));

    await fetch(`${SUPABASE_URL}/rest/v1/activities?on_conflict=id`, {
      method: "POST",
      headers: { ...svc, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(mapped),
    });

    synced += mapped.length;
    if (activities.length < 100) break;
  }

  await fetch(`${SUPABASE_URL}/rest/v1/strava_links?user_id=eq.${userId}`, {
    method: "PATCH",
    headers: svc,
    body: JSON.stringify({
      last_sync_at: new Date().toISOString(),
      deauthorized_at: null,
    }),
  });

  return synced;
}

Deno.serve(async (req) => {
  if (req.headers.get("x-cron-secret") !== CRON_SECRET || !CRON_SECRET) {
    return json({ error: "forbidden" }, 403);
  }

  const links = await fetch(
    `${SUPABASE_URL}/rest/v1/strava_links?deauthorized_at=is.null&select=user_id`,
    { headers: svc },
  ).then((r) => r.json());

  const results = [];
  for (const link of Array.isArray(links) ? links : []) {
    try {
      results.push({ user_id: link.user_id, synced: await syncUser(link.user_id) });
    } catch (error) {
      results.push({ user_id: link.user_id, error: String(error) });
    }
  }

  return json({ users: results.length, results });
});
