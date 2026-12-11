/**
 * Everwold progress engine.
 *
 * Validates that a scene is unlocked and read in order, records completion,
 * grants collectables, applies collectable transitions and evaluates
 * achievements. All writes are idempotent.
 *
 * Deploy with verify_jwt = true.
 */

import { catalog } from "./catalog.ts";

type Scene = {
  id: string;
  type: string;
  distanceKm: number | null;
  unlock: string;
  order: number;
  choiceId: string | null;
  collectableUnlocks: readonly string[];
  collectableTransitions: readonly { id: string; status: string }[];
};

type Choice = {
  id: string;
  sceneId: string;
  optionIds: readonly string[];
};

type Achievement = {
  id: string;
  rule: Record<string, unknown>;
};

const SCENES = catalog.scenes as unknown as readonly Scene[];
const CHOICES = catalog.choices as unknown as readonly Choice[];
const ACHIEVEMENTS = catalog.achievements as unknown as readonly Achievement[];

const SCENE_BY_ID = new Map(SCENES.map((scene) => [scene.id, scene]));
const CHOICE_BY_ID = new Map(CHOICES.map((choice) => [choice.id, choice]));

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const REST = `${SUPABASE_URL}/rest/v1`;

const svc = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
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

async function restGet(path: string): Promise<any[]> {
  const res = await fetch(`${REST}/${path}`, { headers: svc });
  if (!res.ok) {
    console.error("REST GET failed", path, res.status, await res.text());
    throw new Error(`GET ${path} failed`);
  }
  const body = await res.json();
  return Array.isArray(body) ? body : [];
}

async function restPost(
  path: string,
  body: unknown,
  prefer: string,
): Promise<any[]> {
  const res = await fetch(`${REST}/${path}`, {
    method: "POST",
    headers: {
      ...svc,
      "Content-Type": "application/json",
      Prefer: prefer,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error("REST POST failed", path, res.status, await res.text());
    throw new Error(`POST ${path} failed`);
  }
  const text = await res.text();
  if (!text) return [];
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : [];
}

async function journeyFor(uid: string) {
  const rows = await restGet(
    `journeys?user_id=eq.${encodeURIComponent(uid)}&theme=eq.everwold&select=*`,
  );
  if (!rows[0]) throw new Error("journey_missing");
  return rows[0] as {
    id: string;
    start_date: string;
    sports: string;
  };
}

async function computeKm(journey: { id: string; start_date: string; sports: string }) {
  const rows = await restGet(
    `activities?journey_id=eq.${encodeURIComponent(journey.id)}` +
      `&occurred_on=gte.${journey.start_date}` +
      "&select=sport,distance_m",
  );
  const mode =
    journey.sports === "wheel" || journey.sports === "both"
      ? journey.sports
      : "foot";
  const selected = rows.filter((activity) =>
    mode === "both"
      ? activity.sport === "foot" || activity.sport === "wheel"
      : activity.sport === mode,
  );
  return selected.reduce((sum, activity) => sum + Number(activity.distance_m), 0) / 1000;
}

async function loadState(journeyId: string) {
  const [scenes, choices, collectables, achievements] = await Promise.all([
    restGet(
      `scene_progress?journey_id=eq.${encodeURIComponent(journeyId)}` +
        "&select=scene_id,completed_at",
    ),
    restGet(
      `choice_saves?journey_id=eq.${encodeURIComponent(journeyId)}` +
        "&select=choice_id,option_id",
    ),
    restGet(
      `collectable_grants?journey_id=eq.${encodeURIComponent(journeyId)}` +
        "&select=collectable_id,status",
    ),
    restGet(
      `achievement_grants?journey_id=eq.${encodeURIComponent(journeyId)}` +
        "&select=achievement_id",
    ),
  ]);

  return {
    completed: new Set(
      scenes.filter((row) => row.completed_at).map((row) => row.scene_id),
    ),
    choices: choices.length,
    collectables: new Map(
      collectables.map((row) => [row.collectable_id, row.status]),
    ),
    achievements: new Set(achievements.map((row) => row.achievement_id)),
  };
}

function firstMissingPrerequisite(
  scene: Scene,
  completed: Set<string>,
): string | null {
  const prior = SCENES.filter(
    (item) =>
      item.type !== "prologue" &&
      item.distanceKm != null &&
      item.order < scene.order,
  ).sort((a, b) => a.order - b.order);

  for (const item of prior) {
    if (!completed.has(item.id)) return item.id;
  }
  return null;
}

function validateUnlock(
  scene: Scene,
  completed: Set<string>,
  km: number,
): { ok: true } | { ok: false; error: string; nextSceneId?: string } {
  if (completed.has(scene.id)) return { ok: true };
  if (scene.type === "prologue") return { ok: true };
  if (scene.type === "epilogue") {
    return completed.has("EW_B01_CH21")
      ? { ok: true }
      : { ok: false, error: "scene_locked", nextSceneId: "EW_B01_CH21" };
  }
  if (scene.distanceKm != null && km + 1e-6 < scene.distanceKm) {
    return { ok: false, error: "distance_locked" };
  }

  const missing = firstMissingPrerequisite(scene, completed);
  if (missing) {
    return { ok: false, error: "scene_locked", nextSceneId: missing };
  }
  return { ok: true };
}

async function grantCollectablesAndTransitions(
  journeyId: string,
  scene: Scene,
): Promise<{ collectables: string[]; transitions: string[] }> {
  const now = new Date().toISOString();
  const collectables: string[] = [];
  const transitions: string[] = [];

  for (const collectableId of scene.collectableUnlocks) {
    const rows = await restPost(
      "collectable_grants?on_conflict=journey_id,collectable_id",
      {
        journey_id: journeyId,
        collectable_id: collectableId,
        status: "held",
      },
      "resolution=ignore-duplicates,return=representation",
    );
    for (const row of rows) collectables.push(row.collectable_id);
  }

  for (const transition of scene.collectableTransitions) {
    const rows = await restPost(
      "collectable_grants?on_conflict=journey_id,collectable_id",
      {
        journey_id: journeyId,
        collectable_id: transition.id,
        status: transition.status,
        transitioned_at: now,
      },
      "resolution=merge-duplicates,return=representation",
    );
    for (const row of rows) transitions.push(row.collectable_id);
  }

  return { collectables, transitions };
}

function achievementEarned(
  achievement: Achievement,
  state: Awaited<ReturnType<typeof loadState>>,
): boolean {
  const rule = achievement.rule as Record<string, any>;

  if (Array.isArray(rule.all_completed_milestones)) {
    if (!rule.all_completed_milestones.every((id: string) => state.completed.has(id))) {
      return false;
    }
  }

  if (Array.isArray(rule.all_discovered_collectables)) {
    if (
      !rule.all_discovered_collectables.every((id: string) =>
        state.collectables.has(id),
      )
    ) {
      return false;
    }
  }

  if (rule.collectable_status) {
    const { id, status } = rule.collectable_status;
    if (state.collectables.get(id) !== status) return false;
  }

  if (typeof rule.minimum_saved_choice_reflections === "number") {
    if (state.choices < rule.minimum_saved_choice_reflections) return false;
  }

  return true;
}

async function grantAchievements(journeyId: string): Promise<string[]> {
  const state = await loadState(journeyId);
  const newlyEarned: string[] = [];

  for (const achievement of ACHIEVEMENTS) {
    if (state.achievements.has(achievement.id)) continue;
    if (!achievementEarned(achievement, state)) continue;

    const rows = await restPost(
      "achievement_grants?on_conflict=journey_id,achievement_id",
      { journey_id: journeyId, achievement_id: achievement.id },
      "resolution=ignore-duplicates,return=representation",
    );
    for (const row of rows) newlyEarned.push(row.achievement_id);
  }

  return newlyEarned;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const uid = userId(req);
  if (!uid) return json({ error: "unauthenticated" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  const action = String(body.action ?? "");
  const journey = await journeyFor(uid).catch(() => null);
  if (!journey) return json({ error: "journey_missing" }, 400);

  if (action === "save_choice") {
    const choiceId = String(body.choiceId ?? "");
    const optionId = String(body.optionId ?? "");
    const choice = CHOICE_BY_ID.get(choiceId);
    if (!choice || !choice.optionIds.includes(optionId)) {
      return json({ error: "invalid_choice" }, 400);
    }

    const state = await loadState(journey.id);
    const scene = SCENE_BY_ID.get(choice.sceneId);
    if (!scene) return json({ error: "unknown_scene" }, 400);
    const km = await computeKm(journey);
    const unlock = validateUnlock(scene, state.completed, km);
    if (!unlock.ok) return json(unlock, 409);

    await restPost(
      "choice_saves?on_conflict=journey_id,choice_id",
      {
        journey_id: journey.id,
        choice_id: choiceId,
        option_id: optionId,
        saved_at: new Date().toISOString(),
      },
      "resolution=merge-duplicates,return=representation",
    );

    const achievements = await grantAchievements(journey.id);
    return json({ ok: true, choiceId, optionId, granted: { achievements } });
  }

  if (action !== "complete_scene") {
    return json({ error: "unknown_action" }, 400);
  }

  const sceneId = String(body.sceneId ?? "");
  const scene = SCENE_BY_ID.get(sceneId);
  if (!scene) return json({ error: "unknown_scene" }, 400);

  const state = await loadState(journey.id);
  const km = await computeKm(journey);
  const unlock = validateUnlock(scene, state.completed, km);
  if (!unlock.ok) return json(unlock, 409);

  await restPost(
    "scene_progress?on_conflict=journey_id,scene_id",
    {
      journey_id: journey.id,
      scene_id: scene.id,
      unlocked_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
    },
    "resolution=merge-duplicates,return=representation",
  );

  const grantedCollectables = await grantCollectablesAndTransitions(
    journey.id,
    scene,
  );
  const achievements = await grantAchievements(journey.id);

  return json({
    ok: true,
    sceneId: scene.id,
    granted: {
      collectables: grantedCollectables.collectables,
      transitions: grantedCollectables.transitions,
      achievements,
    },
  });
});
