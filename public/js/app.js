/**
 * Everwold app shell.
 *
 * Phase 2 scope: load the generated content model, render the free prologue,
 * show a signed-in journey card and let the reader open any distance-unlocked
 * scene. Progress saving, choices and rewards arrive in later phases.
 */

import { mountAccount, openAccount, openAuth, toast } from "./account.js?v=9";
import { fetchJourney } from "./strava.js?v=9";
import { FALLBACK_GOAL_KM, STRAVA_READY } from "./config.js?v=9";
import { supabase } from "./auth.js?v=9";

const app = document.getElementById("app");
const readingProgress = document.getElementById("reading-progress");
const readingBar = readingProgress?.querySelector("span");

let content = null;
let session = null;
let journey = null;
let view = "home";
let sceneId = null;
let activityChannel = null;
let realtimeTimer = null;

const sceneById = new Map();
const distanceScenes = [];

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

function inline(value) {
  return escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>");
}

function renderBlocks(body) {
  return String(body)
    .split(/\n{2,}/)
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return "";
      if (trimmed === "---") return '<hr class="scene-break" />';
      if (trimmed.startsWith("# ")) return `<h2>${inline(trimmed.slice(2))}</h2>`;
      return `<p>${inline(trimmed).replace(/\n/g, "<br />")}</p>`;
    })
    .join("");
}

function sceneAtKm(km) {
  let current = null;
  for (const scene of distanceScenes) {
    if (scene.distanceKm <= km) current = scene;
    else break;
  }
  return current;
}

function kmNow() {
  return Number(journey?.journey?.km ?? 0);
}

function goalKm() {
  return Number(journey?.journey?.goalKm ?? content?.book?.goalKm ?? FALLBACK_GOAL_KM);
}

function typeLabel(scene) {
  if (scene.type === "prologue") return "Prologue";
  if (scene.type === "epilogue") return "Epilogue";
  if (scene.type === "chapter") return scene.act ? `Act ${scene.act}` : "Chapter";
  return "A moment on the road";
}

function artBlock(scene, className = "scene-art") {
  if (!scene.art) return "";
  return `<figure class="${className}">
    <img src="${escapeHtml(scene.art)}" alt="" loading="lazy" />
  </figure>`;
}

function sectionBlock(section) {
  const kind = ["journal", "meanwhile"].includes(section.kind)
    ? section.kind
    : "plain";
  return `<section class="scene-insert ${kind}">
    <h2>${inline(section.title)}</h2>
    ${renderBlocks(section.body)}
  </section>`;
}

function renderScene(scene) {
  const sections = (scene.sections ?? []).map(sectionBlock).join("");
  const endMatter = scene.endMatter
    ? `<section class="end-matter">${renderBlocks(scene.endMatter)}</section>`
    : "";

  return `<div class="reader-wrap">
    <nav class="reader-nav">
      <button class="button ghost" type="button" data-home>← Back to the journey</button>
      <span class="reader-meta">${typeLabel(scene)}${
        scene.distanceKm != null ? ` · ${scene.distanceKm} km` : ""
      }</span>
    </nav>
    <article class="scene">
      ${artBlock(scene, "scene-art")}
      <header class="scene-header">
        <p class="eyebrow">${typeLabel(scene)}</p>
        <h1>${inline(scene.title)}</h1>
      </header>
      <div class="scene-body">${renderBlocks(scene.body)}</div>
      ${sections}
      ${endMatter}
    </article>
    <nav class="reader-nav bottom">
      <button class="button ghost" type="button" data-home>← Back to the journey</button>
    </nav>
  </div>`;
}

function renderHome() {
  const prologue = sceneById.get("EW_B01_PROLOGUE");
  const km = kmNow();
  const goal = goalKm();
  const percent = Math.min(100, Math.round((km / goal) * 100));
  const barPercent = km > 0 ? Math.max(1, percent) : 0;
  const percentLabel = km > 0 && percent === 0 ? "<1" : String(percent);
  const current = sceneAtKm(km);
  const linked = Boolean(journey?.strava?.linked);
  const chapters = content.scenes.filter((scene) => scene.type === "chapter");

  if (!session) {
    return `<section class="landing">
      <div class="hero">
        ${artBlock(prologue, "hero-art")}
        <div class="hero-shade"></div>
        <div class="hero-copy">
          <p class="eyebrow">Book I · The Long Road Home</p>
          <h1>Everwold</h1>
          <p class="tagline">Their journey. Your miles. One adventure.</p>
          <p class="hero-lede">
            An original woodland fantasy. Read the prologue free, then let your
            runs and walks carry Pip, Rowan and Bramble home.
          </p>
          <div class="hero-actions">
            <button class="button primary" type="button" data-auth="signup">Create your account</button>
            <button class="button subtle" type="button" data-auth="signin">I already have one</button>
          </div>
          <p class="fine">No leaderboards. No streaks. No penalty for resting.</p>
        </div>
      </div>

      <article class="prologue-card">
        <p class="eyebrow">Free prologue</p>
        <h2>${inline(prologue.title)}</h2>
        <div class="scene-body">${renderBlocks(prologue.body)}</div>
        <div class="prologue-cta">
          <p>Continue to Chapter I when you are ready.</p>
          <button class="button primary" type="button" data-auth="signup">Start your journey</button>
          <button class="button subtle" type="button" data-auth="signin">Sign in</button>
        </div>
      </article>
    </section>`;
  }

  const chapterList = chapters
    .map((chapter) => {
      const unlocked = chapter.distanceKm <= km;
      return `<li class="${unlocked ? "unlocked" : "locked"}">
        <button type="button" ${unlocked ? `data-scene="${chapter.id}"` : "disabled"}>
          <span class="chapter-km">${chapter.distanceKm} km</span>
          <span class="chapter-name">${inline(chapter.title)}</span>
          <span class="chapter-state">${unlocked ? "Open" : "Locked"}</span>
        </button>
      </li>`;
    })
    .join("");

  return `<section class="journey">
    <header class="journey-header">
      <p class="eyebrow">Your journey</p>
      <h1>Welcome, ${inline(journey?.athlete?.name ?? "traveller")}.</h1>
      <p class="journey-sub">${
        linked
          ? "Your Strava activities are the road beneath their feet."
          : "Connect Strava to turn your runs and walks into miles."
      }</p>
    </header>

    <div class="progress-card">
      <div class="progress-line">
        <span>${km.toFixed(1)} km</span>
        <span>${goal} km</span>
      </div>
      <div class="progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${km}">
        <span style="width:${barPercent}%"></span>
      </div>
      <p class="fine">${percentLabel}% of the road home</p>
      <div class="progress-actions">
        <button class="button primary" type="button" ${
          current ? `data-scene="${current.id}"` : "disabled"
        }>Continue reading</button>
        ${
          journey?.demo
            ? `<span class="fine">Local demo preview</span>`
            : `<button class="button subtle" type="button" data-open-account>
                ${linked || !STRAVA_READY ? "Account" : "Connect Strava"}
              </button>`
        }
      </div>
    </div>

    <div class="current-card">
      <p class="eyebrow">You are here</p>
      <h2>${current ? inline(current.title) : "The road awaits"}</h2>
      <p>${
        current
          ? `${typeLabel(current)} · ${current.distanceKm} km`
          : "Connect Strava and take your first step."
      }</p>
    </div>

    <section class="chapter-list">
      <div class="list-head">
        <h2>The chronicle</h2>
        <span>${chapters.filter((chapter) => chapter.distanceKm <= km).length} of ${chapters.length} chapters unlocked</span>
      </div>
      <ol>${chapterList}</ol>
    </section>

    <p class="fine footer-note">
      Free prologue · Book I is 500 km across 21 chapters. Reading progress,
      choices and keepsakes arrive in the next build.
    </p>
  </section>`;
}

function render() {
  if (!content) {
    app.innerHTML = `<p class="loading">Loading the story…</p>`;
    return;
  }

  if (view === "reader") {
    const scene = sceneById.get(sceneId);
    if (!scene) {
      view = "home";
      render();
      return;
    }
    document.title = `${scene.title} — Everwold`;
    app.innerHTML = renderScene(scene);
    readingProgress.hidden = false;
    window.scrollTo({ top: 0, behavior: "instant" });
    requestAnimationFrame(updateReadingProgress);
    return;
  }

  document.title = "Everwold — Book I: The Long Road Home";
  readingProgress.hidden = true;
  app.innerHTML = renderHome();
}

function openReader(id) {
  sceneId = id;
  view = "reader";
  render();
}

function goHome() {
  view = "home";
  sceneId = null;
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function updateReadingProgress() {
  if (!readingBar || !readingProgress || readingProgress.hidden) return;
  const max = document.documentElement.scrollHeight - window.innerHeight;
  const percent = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
  readingBar.style.width = `${percent}%`;
}

async function refreshJourney() {
  if (!session) {
    journey = null;
    return;
  }
  try {
    journey = await fetchJourney(session);
  } catch (error) {
    console.warn("Journey fetch failed", error);
    journey = null;
  }
}

function subscribeToActivities(nextSession) {
  if (activityChannel) {
    supabase.removeChannel(activityChannel);
    activityChannel = null;
  }
  if (!nextSession) return;

  activityChannel = supabase
    .channel(`everwold-activities:${nextSession.user.id}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "activities",
        filter: `user_id=eq.${nextSession.user.id}`,
      },
      () => {
        clearTimeout(realtimeTimer);
        realtimeTimer = setTimeout(() => {
          refreshJourney().then(() => {
            if (view === "home") render();
          });
        }, 350);
      },
    )
    .subscribe();
}

async function handleSession(next) {
  session = next;
  await refreshJourney();
  subscribeToActivities(session);
  render();
}

async function loadContent() {
  const response = await fetch("data/content.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(`Content failed: ${response.status}`);
  return response.json();
}

app.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  const sceneButton = target.closest("[data-scene]");
  if (sceneButton) {
    openReader(sceneButton.dataset.scene);
    return;
  }

  const authButton = target.closest("[data-auth]");
  if (authButton) {
    openAuth(authButton.dataset.auth);
    return;
  }

  if (target.closest("[data-open-account]")) {
    openAccount();
    return;
  }

  if (target.closest("[data-home]")) {
    goHome();
  }
});

window.addEventListener("scroll", updateReadingProgress, { passive: true });
window.addEventListener("resize", updateReadingProgress);

async function main() {
  try {
    content = await loadContent();
  } catch (error) {
    console.error(error);
    app.innerHTML = `<div class="error-card">
      <h1>The story could not load.</h1>
      <p>Run <code>python scripts/build_content.py</code> and
      <code>python scripts/sync_public.py</code>, then refresh.</p>
    </div>`;
    return;
  }

  for (const scene of content.scenes) sceneById.set(scene.id, scene);
  distanceScenes.push(
    ...content.scenes
      .filter((scene) => scene.distanceKm != null)
      .sort((a, b) => a.distanceKm - b.distanceKm),
  );

  // Local-only preview for design review: /?preview=EW_B01_CH01
  // Local-only journey demo: /?demo=42 (km)
  const params = new URLSearchParams(location.search);
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  const demo = params.get("demo");

  if (local && demo !== null) {
    const km = Math.max(0, Math.min(500, Number(demo) || 0));
    session = {
      user: {
        email: "demo@everwold.local",
        user_metadata: { display_name: "Scott" },
      },
    };
    journey = {
      demo: true,
      athlete: { name: "Scott" },
      journey: {
        startDate: "2026-12-01",
        km,
        goalKm: 500,
        sports: "foot",
      },
      strava: { linked: true },
      progress: {},
    };
    render();
    return;
  }

  const preview = params.get("preview");
  if (preview && local && sceneById.has(preview)) {
    view = "reader";
    sceneId = preview;
  }

  render();
  try {
    await mountAccount(handleSession);
  } catch (error) {
    console.warn("Account mount failed", error);
  }
}

main().catch((error) => {
  console.error(error);
  app.innerHTML = `<p class="loading">Something went wrong. Please refresh.</p>`;
  toast("Something went wrong.");
});
