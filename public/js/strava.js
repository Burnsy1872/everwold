/**
 * Strava linking and journey data.
 *
 * The browser never sees the client secret: it only creates a one-time state
 * row and redirects to Strava. The edge function does the exchange.
 */

import { supabase } from "./auth.js?v=38";
import { SUPABASE_URL, SUPABASE_ANON_KEY, STRAVA_CLIENT_ID } from "./config.js?v=38";

const CALLBACK = `${SUPABASE_URL}/functions/v1/strava-callback`;
const AUTH_HEADERS = (session) => ({
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${session.access_token}`,
});

export async function linkStatus(session) {
  const { data, error } = await supabase
    .from("strava_links")
    .select("athlete_name,last_sync_at,deauthorized_at")
    .eq("user_id", session.user.id)
    .maybeSingle();
  if (error) return null;
  return data;
}

export async function startStravaLink(session) {
  const state = crypto.randomUUID();

  const { error } = await supabase
    .from("oauth_states")
    .insert({ state, user_id: session.user.id });
  if (error) throw error;

  const params = new URLSearchParams({
    client_id: STRAVA_CLIENT_ID,
    response_type: "code",
    redirect_uri: CALLBACK,
    approval_prompt: "auto",
    scope: "read,activity:read_all",
    state,
  });

  location.href = `https://www.strava.com/oauth/authorize?${params.toString()}`;
}

export async function syncStrava(session) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/strava-sync`, {
    method: "POST",
    headers: AUTH_HEADERS(session),
  });
  return res.ok ? res.json() : null;
}

/** Revokes the app with Strava and clears the stored tokens for this athlete. */
export async function disconnectStrava(session) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/strava-disconnect`, {
    method: "POST",
    headers: AUTH_HEADERS(session),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Could not disconnect Strava.");
  }
  return res.json();
}

export async function fetchJourney(session) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/journey`, {
    headers: AUTH_HEADERS(session),
  });
  if (!res.ok) return null;
  return res.json();
}

async function progressRequest(session, payload) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/progress`, {
    method: "POST",
    headers: {
      ...AUTH_HEADERS(session),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(body.error ?? "Progress request failed.");
    error.status = res.status;
    error.data = body;
    throw error;
  }
  return body;
}

export function completeScene(session, sceneId) {
  return progressRequest(session, { action: "complete_scene", sceneId });
}

export function saveChoice(session, choiceId, optionId) {
  return progressRequest(session, {
    action: "save_choice",
    choiceId,
    optionId,
  });
}

export async function deleteAccount(session) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/delete-account`, {
    method: "POST",
    headers: AUTH_HEADERS(session),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Could not delete the account.");
  }
  return res.json();
}
