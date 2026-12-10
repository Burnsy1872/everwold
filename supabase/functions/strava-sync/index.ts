/**
 * Pull the signed-in athlete's Strava activities into the database.
 *
 * Called by the browser after linking and on open when stale. Refreshes the
 * access token when needed, then upserts the last 12 months of activities.
 * Activities before the journey start date are stored but do not count toward
 * the story.
 *
 * Deploy with verify_jwt = true.
 */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CLIENT_ID = Deno.env.get("STRAVA_CLIENT_ID")!;
const CLIENT_SECRET = Deno.env.get("STRAVA_CLIENT_SECRET")!;

const svc = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "content-type": "application/json" },
  });

function userId(req: Request): string | null {
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  const part = token.split(".")[1];
  if (!part) return null;
  const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  try {
    return JSON.parse(atob(padded)).sub ?? null;
  } catch {
    return null;
  }
}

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
    console.error("refresh failed", res.status, await res.text());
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

  if (Array.isArray(rows) && rows[0]?.id) return rows[0].id;

  const created = await fetch(`${SUPABASE_URL}/rest/v1/journeys`, {
    method: "POST",
    headers: { ...svc, Prefer: "return=representation" },
    body: JSON.stringify({
      user_id: userId,
      theme: "everwold",
      start_date: new Date().toISOString().slice(0, 10),
      sports: "foot",
    }),
  }).then((r) => r.json());

  return Array.isArray(created) ? created[0]?.id ?? null : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const uid = userId(req);
  if (!uid) return json({ error: "unauthenticated" }, 401);

  const rows = await fetch(
    `${SUPABASE_URL}/rest/v1/strava_tokens?user_id=eq.${uid}&select=*`,
    { headers: svc },
  ).then((r) => r.json());

  if (!Array.isArray(rows) || rows.length === 0) {
    return json({ error: "not_linked" }, 400);
  }

  const journeyId = await journeyFor(uid);
  if (!journeyId) return json({ error: "journey_missing" }, 500);

  let tokens = rows[0] as Tokens;
  if (tokens.expires_at - 120 <= Math.floor(Date.now() / 1000)) {
    const renewed = await refresh(tokens);
    if (!renewed) return json({ error: "refresh_failed" }, 400);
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
      console.error("activities failed", batch.status, await batch.text());
      return json({ error: "strava_failed", synced }, 502);
    }

    const activities = await batch.json();
    if (!Array.isArray(activities) || activities.length === 0) break;

    const mapped = activities.map((a: Record<string, unknown>) => ({
      id: a.id,
      user_id: uid,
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

  await fetch(`${SUPABASE_URL}/rest/v1/strava_links?user_id=eq.${uid}`, {
    method: "PATCH",
    headers: svc,
    body: JSON.stringify({
      last_sync_at: new Date().toISOString(),
      deauthorized_at: null,
    }),
  });

  return json({ synced, journeyId });
});
