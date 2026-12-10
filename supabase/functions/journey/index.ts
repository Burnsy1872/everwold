/**
 * The signed-in athlete's journey and progress.
 *
 * Returns distance, Strava link state, scene completion, saved choices,
 * collectables and achievements. The client maps distance to scene unlocks
 * from the generated content model; this function owns the user's data.
 *
 * Deploy with verify_jwt = true.
 */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const GOAL_KM = 500;
const CACHE_HEADERS = {
  "cache-control": "no-store",
};
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "GET, OPTIONS",
};

const svc = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, ...CACHE_HEADERS, "content-type": "application/json" },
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

const iso = (date: Date) => date.toISOString().slice(0, 10);
const round1 = (value: number) => Math.round(value * 10) / 10;

type Activity = {
  id: number;
  occurred_on: string;
  sport: string;
  type: string | null;
  name: string | null;
  distance_m: number;
  moving_s: number;
  ascent_m: number;
};

type Journey = {
  id: string;
  theme: string;
  start_date: string;
  sports: string;
  created_at: string;
};

async function getJson(path: string) {
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: svc }).then((r) =>
    r.json()
  );
}

async function ensureJourney(uid: string, profile: Record<string, unknown>) {
  const rows = await getJson(
    `journeys?user_id=eq.${uid}&theme=eq.everwold&select=*`,
  );
  if (Array.isArray(rows) && rows[0]) return rows[0] as Journey;

  const startDate =
    typeof profile.created_at === "string"
      ? profile.created_at.slice(0, 10)
      : iso(new Date());

  const created = await fetch(`${SUPABASE_URL}/rest/v1/journeys`, {
    method: "POST",
    headers: { ...svc, "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({
      user_id: uid,
      theme: "everwold",
      start_date: startDate,
      sports: "foot",
    }),
  }).then((r) => r.json());

  return Array.isArray(created) ? (created[0] as Journey) ?? null : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const uid = userId(req);
  if (!uid) return json({ error: "unauthenticated" }, 401);

  const [profiles, links] = await Promise.all([
    getJson(`profiles?id=eq.${uid}&select=display_name,created_at`),
    getJson(
      `strava_links?user_id=eq.${uid}&select=athlete_name,last_sync_at,deauthorized_at`,
    ),
  ]);

  const profile = Array.isArray(profiles) ? profiles[0] ?? {} : {};
  const link = Array.isArray(links) ? links[0] ?? null : null;

  const journey = await ensureJourney(uid, profile);
  if (!journey) {
    return json({
      error: "journey_missing",
      athlete: { name: profile.display_name ?? "traveller" },
      journey: null,
    });
  }

  const [activities, scenes, choices, collectables, achievements] =
    await Promise.all([
      getJson(
        `activities?journey_id=eq.${journey.id}` +
          `&occurred_on=gte.${journey.start_date}` +
          `&select=id,occurred_on,sport,type,name,distance_m,moving_s,ascent_m` +
          `&order=occurred_on.desc&limit=2000`,
      ),
      getJson(
        `scene_progress?journey_id=eq.${journey.id}&select=scene_id,unlocked_at,completed_at`,
      ),
      getJson(`choice_saves?journey_id=eq.${journey.id}&select=choice_id,option_id,saved_at`),
      getJson(
        `collectable_grants?journey_id=eq.${journey.id}&select=collectable_id,status,granted_at,transitioned_at`,
      ),
      getJson(`achievement_grants?journey_id=eq.${journey.id}&select=achievement_id,earned_at`),
    ]);

  const mode =
    journey.sports === "both" || journey.sports === "wheel"
      ? journey.sports
      : "foot";

  const allRows: Activity[] = Array.isArray(activities) ? activities : [];
  const rows = allRows.filter((activity) =>
    mode === "both"
      ? activity.sport === "foot" || activity.sport === "wheel"
      : activity.sport === mode
  );

  const km = round1(
    rows.reduce((sum, activity) => sum + activity.distance_m, 0) / 1000,
  );

  const sceneRows = Array.isArray(scenes) ? scenes : [];
  const choiceRows = Array.isArray(choices) ? choices : [];
  const collectableRows = Array.isArray(collectables) ? collectables : [];
  const achievementRows = Array.isArray(achievements) ? achievements : [];

  return json({
    source: "supabase",
    today: iso(new Date()),
    athlete: {
      name: profile.display_name ?? "traveller",
    },
    journey: {
      id: journey.id,
      theme: journey.theme,
      startDate: journey.start_date,
      sports: mode,
      km,
      goalKm: GOAL_KM,
      remainingKm: round1(Math.max(0, GOAL_KM - km)),
    },
    strava: {
      linked: Boolean(link && !link.deauthorized_at),
      athleteName: link?.athlete_name ?? null,
      lastSyncAt: link?.last_sync_at ?? null,
      deauthorizedAt: link?.deauthorized_at ?? null,
    },
    progress: {
      unlockedSceneIds: sceneRows
        .filter((row: Record<string, unknown>) => row.unlocked_at)
        .map((row: Record<string, unknown>) => row.scene_id),
      completedSceneIds: sceneRows
        .filter((row: Record<string, unknown>) => row.completed_at)
        .map((row: Record<string, unknown>) => row.scene_id),
      choices: Object.fromEntries(
        choiceRows.map((row: Record<string, unknown>) => [
          row.choice_id,
          row.option_id,
        ]),
      ),
      collectables: Object.fromEntries(
        collectableRows.map((row: Record<string, unknown>) => [
          row.collectable_id,
          {
            status: row.status,
            grantedAt: row.granted_at,
            transitionedAt: row.transitioned_at,
          },
        ]),
      ),
      achievements: achievementRows.map(
        (row: Record<string, unknown>) => row.achievement_id,
      ),
    },
    recentActivities: rows.slice(0, 20).map((activity) => ({
      id: activity.id,
      date: activity.occurred_on,
      sport: activity.sport,
      type: activity.type,
      name: activity.name,
      km: round1(activity.distance_m / 1000),
      movingS: activity.moving_s,
      ascentM: activity.ascent_m,
    })),
  });
});
