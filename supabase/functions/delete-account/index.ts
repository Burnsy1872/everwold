/**
 * Delete the signed-in athlete's account.
 *
 * Deauthorises Strava where possible, then deletes the auth user. Profiles,
 * journeys, activities, tokens and progress cascade. This is deliberately a
 * service-role operation: the browser cannot delete auth users directly.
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
  if (!res.ok) return null;
  const next = await res.json();
  return {
    ...tokens,
    access_token: next.access_token,
    refresh_token: next.refresh_token,
    expires_at: next.expires_at,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const uid = userId(req);
  if (!uid) return json({ error: "unauthenticated" }, 401);

  const rows = await fetch(
    `${SUPABASE_URL}/rest/v1/strava_tokens?user_id=eq.${uid}&select=*`,
    { headers: svc },
  ).then((r) => r.json());

  if (Array.isArray(rows) && rows.length) {
    let tokens = rows[0] as Tokens;
    if (tokens.expires_at - 120 <= Math.floor(Date.now() / 1000)) {
      tokens = (await refresh(tokens)) ?? tokens;
    }
    const res = await fetch("https://www.strava.com/oauth/deauthorize", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ access_token: tokens.access_token }),
    });
    if (!res.ok) {
      console.error("deauthorize failed", res.status, await res.text());
    }
  }

  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${uid}`, {
    method: "DELETE",
    headers: svc,
  });

  if (!res.ok) {
    console.error("delete failed", res.status, await res.text());
    return json({ error: "delete_failed" }, 500);
  }

  return json({ ok: true });
});
