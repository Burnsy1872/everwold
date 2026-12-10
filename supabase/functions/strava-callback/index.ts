/**
 * Strava OAuth callback.
 *
 * Strava redirects here with ?code and ?state. The state row identifies the
 * user (the redirect carries no Supabase session). We exchange the code for
 * tokens, store them with the service role, then send the browser back to the
 * app.
 *
 * Deploy with verify_jwt = false: Strava cannot send a Supabase token.
 */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CLIENT_ID = Deno.env.get("STRAVA_CLIENT_ID")!;
const CLIENT_SECRET = Deno.env.get("STRAVA_CLIENT_SECRET")!;
const APP_URL = Deno.env.get("APP_URL") ?? "http://localhost:8123";

const svc = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const back = (status: string) =>
    Response.redirect(`${APP_URL}/?strava=${encodeURIComponent(status)}`, 302);

  if (url.searchParams.get("error")) return back("denied");

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return back("missing");

  const states = await fetch(
    `${SUPABASE_URL}/rest/v1/oauth_states?state=eq.${encodeURIComponent(state)}&select=user_id,created_at`,
    { headers: svc },
  ).then((r) => r.json());

  if (!Array.isArray(states) || states.length === 0) return back("bad_state");
  const { user_id, created_at } = states[0];

  await fetch(
    `${SUPABASE_URL}/rest/v1/oauth_states?state=eq.${encodeURIComponent(state)}`,
    { method: "DELETE", headers: svc },
  );

  if (Date.now() - new Date(created_at).getTime() > 10 * 60 * 1000) {
    return back("expired");
  }

  const tokenResponse = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      code,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenResponse.ok) {
    console.error("exchange failed", tokenResponse.status, await tokenResponse.text());
    return back("exchange_failed");
  }

  const token = await tokenResponse.json();

  await fetch(`${SUPABASE_URL}/rest/v1/strava_tokens`, {
    method: "POST",
    headers: { ...svc, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      user_id,
      access_token: token.access_token,
      refresh_token: token.refresh_token,
      expires_at: token.expires_at,
      scope: token.scope ?? null,
      updated_at: new Date().toISOString(),
    }),
  });

  await fetch(`${SUPABASE_URL}/rest/v1/strava_links`, {
    method: "POST",
    headers: { ...svc, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      user_id,
      athlete_id: token.athlete.id,
      athlete_name: [token.athlete.firstname, token.athlete.lastname]
        .filter(Boolean)
        .join(" "),
      connected_at: new Date().toISOString(),
      deauthorized_at: null,
    }),
  });

  return back("linked");
});
