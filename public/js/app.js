/**
 * Everwold app shell.
 *
 * Phase 2 scope: load the generated content model, render the free prologue,
 * show a signed-in journey card and let the reader open any distance-unlocked
 * scene. Progress saving, choices and rewards arrive in later phases.
 */

import { mountAccount, openAuth, toast } from "./account.js?v=56";
import {
  completeScene,
  fetchJourney,
  saveChoice,
} from "./strava.js?v=56";
import { FALLBACK_GOAL_KM, STRAVA_READY } from "./config.js?v=56";
import { supabase } from "./auth.js?v=56";

const app = document.getElementById("app");
const readingProgress = document.getElementById("reading-progress");
const readingBar = readingProgress?.querySelector("span");
const rewardDialog = document.getElementById("reward-dialog");
const rewardKind = document.getElementById("reward-kind");
const rewardImage = document.getElementById("reward-image");
const rewardName = document.getElementById("reward-name");
const rewardDescription = document.getElementById("reward-description");
const rewardProgress = document.getElementById("reward-progress");
const rewardContinue = document.getElementById("reward-continue");

let content = null;
let session = null;
let journey = null;
let view = "home";
let sceneId = null;
let activityChannel = null;
let realtimeTimer = null;
let preparedJournal = null;
let showAllChapters = false;
const JOURNEY_CACHE = "everwold:journey-cache";

const sceneById = new Map();
const distanceScenes = [];
const collectableById = new Map();
const achievementById = new Map();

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

function completedSet() {
  return new Set(journey?.progress?.completedSceneIds ?? []);
}

function nextScene() {
  const completed = completedSet();
  const km = kmNow();

  if (completed.has("EW_B01_CH21") && !completed.has("EW_B01_EPILOGUE")) {
    return sceneById.get("EW_B01_EPILOGUE") ?? null;
  }

  return (
    distanceScenes.find(
      (scene) => scene.distanceKm <= km && !completed.has(scene.id),
    ) ?? null
  );
}

function nextLockedScene() {
  const completed = completedSet();
  const km = kmNow();
  return (
    distanceScenes.find(
      (scene) => scene.distanceKm > km && !completed.has(scene.id),
    ) ?? null
  );
}

let rewardQueue = [];
let rewardTotal = 0;
let rewardResolve = null;

function rewardItems(granted) {
  const items = [];
  for (const id of granted?.collectables ?? []) {
    const item = collectableById.get(id);
    if (item) {
      items.push({
        kind: "Keepsake unlocked",
        name: item.name,
        description: item.description ?? "",
        art: item.art ?? "",
      });
    }
  }
  for (const id of granted?.achievements ?? []) {
    const item = achievementById.get(id);
    if (item) {
      items.push({
        kind: "Achievement unlocked",
        name: item.name,
        description: item.description ?? "",
        art: item.art ?? "",
      });
    }
  }
  return items;
}

function finishRewards() {
  const resolve = rewardResolve;
  rewardResolve = null;
  rewardQueue = [];
  rewardTotal = 0;
  if (rewardDialog?.open) rewardDialog.close();
  else rewardDialog?.removeAttribute("open");
  if (resolve) resolve();
}

function renderReward() {
  if (!rewardQueue.length) {
    finishRewards();
    return;
  }
  const item = rewardQueue[0];
  rewardKind.textContent = item.kind;
  rewardName.textContent = item.name;
  rewardDescription.textContent = item.description;
  rewardDescription.hidden = !item.description;
  rewardImage.hidden = !item.art;
  if (item.art) rewardImage.src = item.art;
  else rewardImage.removeAttribute("src");
  const current = rewardTotal - rewardQueue.length + 1;
  rewardProgress.hidden = rewardTotal <= 1;
  rewardProgress.textContent = rewardTotal > 1 ? `${current} of ${rewardTotal}` : "";
  rewardContinue.textContent = rewardQueue.length > 1 ? "Next unlock" : "Continue";
}

function advanceReward() {
  rewardQueue.shift();
  if (rewardQueue.length) renderReward();
  else finishRewards();
}

function showRewards(granted) {
  const items = rewardItems(granted);
  if (!items.length || !rewardDialog) return Promise.resolve();

  if (rewardDialog?.open) {
    rewardQueue.push(...items);
    rewardTotal += items.length;
    renderReward();
    return Promise.resolve();
  }

  rewardQueue = items;
  rewardTotal = items.length;
  renderReward();

  return new Promise((resolve) => {
    rewardResolve = resolve;
    if (typeof rewardDialog?.showModal === "function") rewardDialog.showModal();
    else rewardDialog?.setAttribute("open", "");
    rewardContinue?.focus();
  });
}

function typeLabel(scene) {
  if (scene.type === "prologue") return "Prologue";
  if (scene.type === "epilogue") return "Epilogue";
  if (scene.type === "chapter") return scene.act ? `Act ${scene.act}` : "Chapter";
  return "A moment on the road";
}

function sceneTeaser(scene) {
  if (!scene?.body) return "";
  const first = String(scene.body)
    .split(/\n{2,}/)[0]
    .replace(/^#+\s*/, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (!first) return "";
  return first.length > 150 ? `${first.slice(0, 147).trimEnd()}…` : first;
}

function readingMinutes(scene) {
  return Math.max(1, Math.ceil(Number(scene?.wordCount ?? 0) / 180));
}

function shortDate(iso) {
  if (!iso) return "";
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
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

function renderChoice(choice, savedOptionId) {
  const saved = choice.options.find((option) => option.id === savedOptionId);
  return `<section class="scene-choice">
    <p class="eyebrow">A moment to reflect</p>
    <h2>${inline(choice.prompt)}</h2>
    <div class="choice-options">
      ${choice.options
        .map(
          (option) => `<button
            type="button"
            class="choice-option ${savedOptionId === option.id ? "selected" : ""}"
            data-choice-id="${choice.id}"
            data-option-id="${option.id}"
          >${inline(option.label)}</button>`,
        )
        .join("")}
    </div>
    <p class="choice-response" ${saved ? "" : "hidden"}>${saved ? inline(saved.response) : ""}</p>
    <p class="choice-reflection" ${saved ? "" : "hidden"}>
      <span>Journal:</span> ${saved ? inline(saved.journalNote) : ""}
    </p>
  </section>`;
}

function renderScene(scene) {
  const sections = (scene.sections ?? []).map(sectionBlock).join("");
  const endMatter = scene.endMatter
    ? `<section class="end-matter">${renderBlocks(scene.endMatter)}</section>`
    : "";
  const choice = content.choices.find((item) => item.sceneId === scene.id);
  const savedChoiceId = choice ? journey?.progress?.choices?.[choice.id] : null;
  const completed = completedSet().has(scene.id);

  const actions = `<section class="scene-actions">
    ${choice ? renderChoice(choice, savedChoiceId) : ""}
    <div class="scene-actions-row">
      ${
        session
          ? completed
            ? `<span class="read-badge">Read</span>`
            : `<button class="button primary" type="button" data-complete="${scene.id}">Mark as read and continue</button>`
          : `<p class="fine">Sign in to save your progress.</p>`
      }
    </div>
  </section>`;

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
      ${actions}
    </article>
    <nav class="reader-nav bottom">
      <button class="button ghost" type="button" data-home>← Back to the journey</button>
    </nav>
  </div>`;
}

function renderCompletion() {
  const completion = content.completion;
  const completed = completedSet();
  const epilogueRead = completed.has("EW_B01_EPILOGUE");

  return `<section class="completion-screen">
    <div class="completion-medal">
      <img src="${escapeHtml(completion.medalArt)}?v=2" alt="" />
    </div>
    <p class="eyebrow">${escapeHtml(completion.eyebrow)}</p>
    <h1>${escapeHtml(completion.title)}</h1>
    <p class="completion-tagline">${escapeHtml(completion.tagline)}</p>
    <div class="completion-stats">
      <div><strong>${completion.distanceKm}</strong><span>Kilometres</span></div>
      <div><strong>${completion.chapters}</strong><span>Chapters</span></div>
      <div><strong>${completion.acts}</strong><span>Acts</span></div>
    </div>
    <p class="completion-achievement">Legendary achievement</p>
    <h2>${escapeHtml(completion.achievementName)}</h2>
    <p class="completion-description">${escapeHtml(completion.description)}</p>
    <div class="completion-actions">
      <button class="button primary" type="button" data-scene="EW_B01_EPILOGUE">${
        epilogueRead ? "Read the epilogue again" : "Read the epilogue"
      }</button>
      <button class="button subtle" type="button" data-journal>Download Pip’s journal</button>
      <button class="button ghost" type="button" data-home>Back to the journey</button>
    </div>
    <p class="fine">${escapeHtml(completion.thanks)}</p>
  </section>`;
}

function centerMapOnCurrent() {
  const scroll = document.querySelector(".map-scroll");
  if (!scroll || scroll.scrollWidth <= scroll.clientWidth + 2) return;
  const frame = scroll.querySelector(".map-frame");
  const current = scroll.querySelector(".map-pin.traveler");
  if (!frame || !current) return;
  const x = (parseFloat(current.style.left) / 100) * frame.clientWidth;
  const target = x - scroll.clientWidth / 2;
  scroll.scrollLeft = Math.max(
    0,
    Math.min(scroll.scrollWidth - scroll.clientWidth, target),
  );
}

function updateSectionNav() {
  const nav = document.querySelector(".section-nav");
  if (!nav) return;
  const links = [...nav.querySelectorAll("a")];
  let activeId = "journey-top";
  for (const link of links) {
    const target = document.querySelector(link.getAttribute("href"));
    if (target && target.getBoundingClientRect().top <= 150) {
      activeId = target.id;
    }
  }
  for (const link of links) {
    const active = link.getAttribute("href") === `#${activeId}`;
    link.classList.toggle("is-active", active);
    if (active) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}

function routePosition(km) {
  const track = content.route?.track ?? [];
  const waypoints = content.route?.points ?? [];
  if (!track.length) {
    const reached = waypoints.filter((point) => point.km <= km);
    const fallback = reached[reached.length - 1] ?? waypoints[0] ?? { x: 0, y: 0 };
    return { x: fallback.x, y: fallback.y };
  }
  const minKm = track[0].km;
  const maxKm = track[track.length - 1].km;
  const clamped = Math.max(minKm, Math.min(maxKm, Number(km) || 0));
  let index = 0;
  while (index < track.length - 2 && track[index + 1].km <= clamped) {
    index++;
  }
  const a = track[index];
  const b = track[Math.min(track.length - 1, index + 1)];
  if (!b || b.km === a.km) return { x: a.x, y: a.y };
  const fraction = Math.max(0, Math.min(1, (clamped - a.km) / (b.km - a.km)));
  return {
    x: a.x + (b.x - a.x) * fraction,
    y: a.y + (b.y - a.y) * fraction,
  };
}

function renderHome() {
  const prologue = sceneById.get("EW_B01_PROLOGUE");
  const km = kmNow();
  const goal = goalKm();
  const percent = Math.min(100, Math.round((km / goal) * 100));
  const barPercent = km > 0 ? Math.max(1, percent) : 0;
  const percentLabel = km > 0 && percent === 0 ? "<1" : String(percent);
  const completed = completedSet();
  const unlocked = new Set([
    ...(journey?.progress?.unlockedSceneIds ?? []),
    ...(journey?.progress?.completedSceneIds ?? []),
  ]);
  const encounters = content.scenes.filter(
    (scene) => scene.type === "encounter",
  );
  const unlockedMoments = encounters.filter((scene) => unlocked.has(scene.id));
  const next = nextScene();
  const lockedNext = nextLockedScene();
  const current = next ?? lockedNext;
  const currentLocked = !next && Boolean(lockedNext);
  const linked = Boolean(journey?.strava?.linked);
  const chapters = content.scenes.filter((scene) => scene.type === "chapter");
  const chaptersRead = chapters.filter((chapter) =>
    completed.has(chapter.id),
  ).length;
  const remainingKm = Math.max(0, goal - km);
  const currentTeaser = current ? sceneTeaser(current) : "";
  const currentAct =
    current && current.type !== "chapter" ? current.act : null;
  const currentMeta = current
    ? [
        typeLabel(current),
        current.type !== "chapter" && current.act ? `Act ${current.act}` : "",
        current.distanceKm != null ? `${current.distanceKm} km` : "",
        `${readingMinutes(current)} min read`,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const heroChapter =
    [...chapters].reverse().find((chapter) => chapter.distanceKm <= km) ??
    chapters[0];
  const heroArt = heroChapter?.art ?? prologue?.art ?? "";

  if (!session) {
    return `<section class="landing">
      <div class="hero">
        ${artBlock(prologue, "hero-art")}
        <div class="hero-shade"></div>
        <div class="hero-copy">
          <p class="eyebrow">Book I · The Long Road Home</p>
          <h1>Everwold</h1>
          <p class="tagline">Their journey. Your kilometres. One adventure.</p>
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

  const focusId =
    next?.type === "chapter"
      ? next.id
      : lockedNext?.type === "chapter"
        ? lockedNext.id
        : null;
  let focusIndex = chapters.findIndex((chapter) => chapter.id === focusId);
  if (focusIndex < 0) {
    focusIndex = chapters.reduce(
      (last, chapter, index) => (chapter.distanceKm <= km ? index : last),
      0,
    );
  }
  const windowStart = Math.max(0, focusIndex - 1);
  const windowEnd = Math.min(chapters.length - 1, focusIndex + 2);
  const hasHiddenChapters = windowEnd - windowStart + 1 < chapters.length;

  const chapterList = chapters
    .map((chapter, index) => {
      const isCompleted = completed.has(chapter.id);
      const isNext = next?.id === chapter.id;
      const unlocked = chapter.distanceKm <= km;
      const clickable = isCompleted || isNext;
      const outside = index < windowStart || index > windowEnd;
      const state = isCompleted
        ? "Read"
        : isNext
          ? "Next"
          : unlocked
            ? "Open"
            : "Locked";
      const className = isCompleted
        ? "read"
        : isNext
          ? "next"
          : unlocked
            ? "unlocked"
            : "locked";

      return `<li class="${className}${outside ? " is-outside" : ""}">
        <button type="button" ${clickable ? `data-scene="${chapter.id}"` : "disabled"}>
          <span class="chapter-km">${chapter.distanceKm} km</span>
          <span class="chapter-name">${inline(chapter.title)}</span>
          <span class="chapter-state">${state}</span>
        </button>
      </li>`;
    })
    .join("");

  const granted = journey?.progress?.collectables ?? {};
  const earned = new Set(journey?.progress?.achievements ?? []);
  const keepsakes = content.collectables.filter((item) => granted[item.id]);
  const earnedAchievements = content.achievements.filter((item) =>
    earned.has(item.id),
  );

  const scenesRead = journey?.progress?.completedSceneIds?.length ?? 0;
  const unlockedScenes = unlocked.size;
  const recentActivities = journey?.recentActivities ?? [];
  const todayIso = journey?.today ?? new Date().toISOString().slice(0, 10);
  const weekStart = new Date(`${todayIso}T00:00:00Z`);
  const daysSinceMonday = (weekStart.getUTCDay() + 6) % 7;
  weekStart.setUTCDate(weekStart.getUTCDate() - daysSinceMonday);
  const weekStartIso = weekStart.toISOString().slice(0, 10);
  const weekKm = recentActivities
    .filter(
      (activity) =>
        activity.date >= weekStartIso && activity.date <= todayIso,
    )
    .reduce((sum, activity) => sum + Number(activity.km ?? 0), 0);
  const latestActivity = recentActivities[0] ?? null;
  const latestDate = latestActivity ? shortDate(latestActivity.date) : "";
  const latestText = latestActivity
    ? `<strong>${inline(latestActivity.name ?? "an outing")}</strong> · ${Number(latestActivity.km ?? 0).toFixed(1)} km${latestDate ? ` · ${latestDate}` : ""}`
    : linked
      ? "No Strava activity yet — your first step will appear here."
      : "Connect Strava to bring your steps into the story.";

  const lockedKeepsakes = content.collectables.filter((item) => !granted[item.id]);
  const lockedAchievements = content.achievements.filter(
    (item) => !earned.has(item.id),
  );
  const bothEmpty = !keepsakes.length && !earnedAchievements.length;
  const teaser = (entries) =>
    entries.length
      ? `<div class="teaser-grid" aria-label="Still to find">
          ${entries
            .map(
              ({ item, label }) => `<figure class="teaser">
                <span class="teaser-art">
                  <img src="${escapeHtml(item.art)}" alt="" loading="lazy" />
                  <span class="teaser-mark" aria-hidden="true">?</span>
                </span>
                <figcaption>${label}</figcaption>
              </figure>`,
            )
            .join("")}
        </div>`
      : "";
  const combinedTeaser = teaser([
    ...lockedKeepsakes
      .slice(0, 3)
      .map((item) => ({ item, label: "Keepsake" })),
    ...lockedAchievements
      .slice(0, 3)
      .map((item) => ({ item, label: "Achievement" })),
  ]);

  const trailStats = `<section class="trail-stats" aria-label="Journey at a glance">
    <div class="trail-stat">
      <strong>${km.toFixed(1)}</strong>
      <span>km travelled</span>
    </div>
    <div class="trail-stat">
      <strong>${unlockedScenes}</strong>
      <span>${unlockedScenes === 1 ? "scene unlocked" : "scenes unlocked"}</span>
    </div>
    <div class="trail-stat">
      <strong>${keepsakes.length}</strong>
      <span>${keepsakes.length === 1 ? "keepsake" : "keepsakes"}</span>
    </div>
    <div class="trail-stat">
      <strong>${earnedAchievements.length}</strong>
      <span>${earnedAchievements.length === 1 ? "achievement" : "achievements"}</span>
    </div>
    <div class="trail-stat">
      <strong>${weekKm.toFixed(1)}</strong>
      <span>km this week</span>
    </div>
    <p class="trail-latest">
      <span class="trail-latest-label">Last step</span>
      <span>${latestText}</span>
    </p>
  </section>`;

  const routePoints = content.route?.points ?? [];
  const reachedCount = routePoints.filter((point) => point.km <= km).length;
  const currentPoint =
    routePoints[Math.max(0, Math.min(routePoints.length - 1, reachedCount - 1))] ??
    routePoints[0];
  const mapPins = routePoints
    .map((point) => {
      const state = point.km <= km ? "passed" : "locked";
      const label = `${point.name} — ${point.km} km`;
      return `<span class="map-pin ${state}" style="left:${point.x}%;top:${point.y}%" title="${escapeHtml(label)}" aria-hidden="true"></span>`;
    })
    .join("");
  const traveler = routePosition(km);
  const travelerPin = `<span class="map-pin traveler" style="left:${traveler.x}%;top:${traveler.y}%" aria-hidden="true"></span>`;

  const mapCard = `<section class="map-card" id="the-road">
    <div class="list-head">
      <h2>The road</h2>
      <span>${km.toFixed(1)} km · ${escapeHtml(currentPoint?.name ?? "Driftwood Reach")}</span>
    </div>
    <div class="map-scroll" tabindex="0" aria-label="Illustrated map of the Everwold route; scroll horizontally to explore">
      <div class="map-frame" role="img" aria-label="Illustrated map of the Everwold route with 11 waypoints and a marker showing your current position" style="background-image:url('${escapeHtml(content.route.image)}')">
        ${mapPins}
        ${travelerPin}
      </div>
    </div>
    <p class="map-hint">Swipe or scroll to explore the map</p>
  </section>`;

  const unlockPercent = lockedNext
    ? Math.min(100, Math.max(0, (km / lockedNext.distanceKm) * 100))
    : 0;

  const collection = `<section class="collection-card" id="keepsakes">
    <div class="list-head">
      <h2>Keepsakes & achievements</h2>
      <span>${keepsakes.length} keepsakes · ${earnedAchievements.length} achievements</span>
    </div>
    ${
      keepsakes.length
        ? `<div class="keepsake-grid">
            ${keepsakes
              .map(
                (item) => `<figure class="keepsake">
                  <img src="${escapeHtml(item.art)}" alt="" loading="lazy" />
                  <figcaption>${inline(item.name)}</figcaption>
                </figure>`,
              )
              .join("")}
          </div>`
        : bothEmpty
          ? ""
          : teaser(
              lockedKeepsakes
                .slice(0, 4)
                .map((item) => ({ item, label: "Keepsake" })),
            )
    }
    ${
      earnedAchievements.length
        ? `<div class="achievement-grid">
            ${earnedAchievements
              .map(
                (item) => `<figure class="achievement">
                  <img src="${escapeHtml(item.art)}" alt="" loading="lazy" />
                  <figcaption>${inline(item.name)}</figcaption>
                </figure>`,
              )
              .join("")}
          </div>`
        : bothEmpty
          ? combinedTeaser
          : teaser(
              lockedAchievements
                .slice(0, 4)
                .map((item) => ({ item, label: "Achievement" })),
            )
    }
    ${
      bothEmpty
        ? `<p class="fine collection-hint">Keepsakes and achievements reveal themselves as the road unfolds.</p>`
        : ""
    }
  </section>`;

  const latestMoment = unlockedMoments[unlockedMoments.length - 1];
  const openAct = latestMoment?.act ?? null;
  const momentGroups = (content.acts ?? [])
    .map((act) => ({
      act,
      items: unlockedMoments.filter((scene) => scene.act === act.number),
    }))
    .filter((group) => group.items.length);
  const momentsCard = unlockedMoments.length
    ? `<section class="chapter-list moments-card" id="moments">
        <div class="list-head">
          <h2>Moments</h2>
          <span>${unlockedMoments.length} of ${encounters.length} small passages</span>
        </div>
        <p class="fine moments-intro">Small encounters between the chapters. Open any unlocked moment to read it again.</p>
        ${momentGroups
          .map(
            ({ act, items }) => `<details class="moment-act" ${act.number === openAct ? "open" : ""}>
              <summary>
                <span>Act ${act.number} · ${inline(act.title)}</span>
                <span>${items.length} unlocked</span>
                <span class="moment-caret" aria-hidden="true">▾</span>
              </summary>
              <ol>
                ${items
                  .map(
                    (scene) => `<li class="${completed.has(scene.id) ? "read" : "unlocked"}">
                      <button type="button" data-scene="${scene.id}">
                        <span class="chapter-km">${scene.distanceKm} km</span>
                        <span class="chapter-name">${inline(scene.title)}</span>
                        <span class="chapter-state">${completed.has(scene.id) ? "Read" : "Unread"}</span>
                      </button>
                    </li>`,
                  )
                  .join("")}
              </ol>
            </details>`,
          )
          .join("")}
      </section>`
    : "";

  return `<section class="journey" id="journey-top">
    <header class="journey-hero">
      ${
        heroArt
          ? `<figure class="journey-hero-art"><img src="${escapeHtml(heroArt)}" alt="" decoding="async" /></figure>`
          : ""
      }
      <div class="journey-hero-shade"></div>
      <div class="journey-hero-copy">
        <p class="eyebrow">Your journey</p>
        <h1>Welcome, ${inline(journey?.athlete?.name ?? "traveller")}.</h1>
        <p class="journey-sub">${
          linked
            ? "Your Strava activities are the road beneath their feet."
            : "Connect Strava to turn your runs and walks into kilometres."
        }</p>
      </div>
    </header>

    <nav class="section-nav" aria-label="Journey sections">
      <a href="#journey-top">Journey</a>
      <a href="#next-scene">Next</a>
      <a href="#the-road">Road</a>
      <a href="#chronicle">Chronicle</a>
      ${unlockedMoments ? `<a href="#moments">Moments</a>` : ""}
      <a href="#keepsakes">Keepsakes</a>
    </nav>

    ${trailStats}

    <div class="progress-card">
      <div class="progress-line">
        <span>${km.toFixed(1)} km</span>
        <span>${goal} km</span>
      </div>
      <div class="progress-bar" role="progressbar" aria-label="Journey progress" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${km}">
        <span style="width:${barPercent}%"></span>
      </div>
      <p class="fine">${percentLabel}% of the road home</p>
      <div class="progress-meta">
        <span><strong>${remainingKm.toFixed(1)}</strong> km to go</span>
        <span><strong>${chaptersRead}</strong> of ${chapters.length} chapters</span>
        <span><strong>${scenesRead}</strong> of ${content.scenes.length} scenes</span>
      </div>
      <div class="progress-actions">
        ${
          next
            ? `<button class="button primary" type="button" data-scene="${next.id}">Continue reading</button>`
            : ""
        }
        ${
          journey?.demo
            ? `<span class="fine">Local demo preview</span>`
            : ""
        }
        ${
          completed.has("EW_B01_CH21")
            ? `<button class="button subtle" type="button" data-journal>Download journal</button>`
            : ""
        }
      </div>
    </div>

    <div class="current-card" id="next-scene">
      <div class="current-copy">
        <p class="eyebrow">${
          next ? "Next scene" : currentLocked ? "Next unlock" : "Journey complete"
        }${currentAct ? ` · Act ${currentAct}` : ""}</p>
        <h2>${current ? inline(current.title) : "Book I complete"}</h2>
        <p class="current-meta">${currentMeta || "Every scene has been read."}</p>
        ${
          currentTeaser
            ? `<p class="current-teaser">“${escapeHtml(currentTeaser)}”</p>`
            : ""
        }
        ${
          currentLocked
            ? `<div class="unlock-meter" role="progressbar" aria-label="Progress to the next scene" aria-valuemin="0" aria-valuemax="${lockedNext.distanceKm}" aria-valuenow="${km}">
                <span style="width:${unlockPercent}%"></span>
              </div>
              <p class="fine">${(lockedNext.distanceKm - km).toFixed(1)} km to unlock</p>`
            : ""
        }
      </div>
    </div>

    ${mapCard}

    <section class="chapter-list" id="chronicle">
      <div class="list-head">
        <h2>The chronicle</h2>
        <span>${chapters.filter((chapter) => completed.has(chapter.id)).length} of ${chapters.length} chapters read</span>
      </div>
      <ol class="${showAllChapters ? "is-expanded" : "is-collapsed"}">${chapterList}</ol>
      ${
        hasHiddenChapters
          ? `<button class="chronicle-toggle" type="button" data-toggle-chapters aria-expanded="${showAllChapters}">
              ${showAllChapters ? "Show fewer chapters" : `Show all ${chapters.length} chapters`}
            </button>`
          : ""
      }
    </section>

    ${momentsCard}

    ${collection}

    <p class="fine footer-note">
      Free prologue · Book I is 500 km across 21 chapters. Reading progress,
      choices and keepsakes are saved as you go.
    </p>
  </section>`;
}

function render() {
  if (!content) {
    app.innerHTML = `<p class="loading">Loading the story…</p>`;
    return;
  }

  if (view === "completion") {
    document.title = "Book I — Adventure Complete — Everwold";
    readingProgress.hidden = true;
    app.innerHTML = renderCompletion();
    window.scrollTo({ top: 0, behavior: "instant" });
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
  requestAnimationFrame(() => {
    centerMapOnCurrent();
    updateSectionNav();
  });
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

async function handleComplete(sceneId) {
  if (!session) {
    openAuth("signin");
    return;
  }

  const button = document.querySelector(`[data-complete="${sceneId}"]`);
  if (button) {
    button.disabled = true;
    button.textContent = "Saving…";
  }

  try {
    const result = await completeScene(session, sceneId);
    await refreshJourney();

    if (sceneId === "EW_B01_CH21") {
      view = "completion";
      sceneId = null;
      render();
      await showRewards(result.granted);
      return;
    }

    await showRewards(result.granted);

    if (sceneId === "EW_B01_EPILOGUE") {
      goHome();
      toast("Book I complete.");
      return;
    }

    const next = nextScene();
    if (next) {
      openReader(next.id);
    } else {
      goHome();
      toast("All caught up for now.");
    }
  } catch (error) {
    const code = error.data?.error;
    if (code === "scene_locked" && error.data?.nextSceneId) {
      openReader(error.data.nextSceneId);
      toast("Read the road in order.");
      return;
    }
    if (code === "distance_locked") {
      goHome();
      toast("The road has not reached that scene yet.");
      return;
    }
    toast(error.message ?? "Could not save progress.");
    if (button) {
      button.disabled = false;
      button.textContent = "Mark as read and continue";
    }
  }
}

async function handleChoice(choiceId, optionId) {
  if (!session) {
    openAuth("signin");
    return;
  }

  try {
    const result = await saveChoice(session, choiceId, optionId);
    if (journey?.progress?.choices) {
      journey.progress.choices[choiceId] = optionId;
    }
    const scroll = window.scrollY;
    render();
    window.scrollTo({ top: scroll, behavior: "instant" });
    await showRewards(result.granted);
  } catch (error) {
    toast(error.message ?? "Could not save that reflection.");
  }
}

async function imageDataUrl(path, maxSize = 220) {
  try {
    const response = await fetch(path);
    if (!response.ok) return "";
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    return canvas.toDataURL("image/webp", 0.85);
  } catch {
    return "";
  }
}

async function buildJournalHtml() {
  const completion = content.completion;
  const saved = journey?.progress?.choices ?? {};
  const granted = journey?.progress?.collectables ?? {};
  const earned = new Set(journey?.progress?.achievements ?? []);

  const entries = content.journal
    .map(
      (entry) => `<article class="entry">
        <p class="meta">${
          entry.distanceKm != null ? `${entry.distanceKm} km · ` : ""
        }${escapeHtml(entry.sceneTitle)}</p>
        <h2>${escapeHtml(entry.title)}</h2>
        ${renderBlocks(entry.body)}
      </article>`,
    )
    .join("");

  const reflections = content.choices
    .filter((choice) => saved[choice.id])
    .map((choice) => {
      const option = choice.options.find((item) => item.id === saved[choice.id]);
      if (!option) return "";
      return `<li>
        <p class="prompt">${escapeHtml(choice.prompt)}</p>
        <p class="chosen">${escapeHtml(option.label)}</p>
        <p class="note">${escapeHtml(option.journalNote)}</p>
      </li>`;
    })
    .join("");

  const keepsakeItems = content.collectables.filter((item) => granted[item.id]);
  const achievementItems = content.achievements.filter((item) =>
    earned.has(item.id),
  );

  const [medalData, keepsakeImages, achievementImages] = await Promise.all([
    imageDataUrl(`${completion.medalArt}?v=2`),
    Promise.all(
      keepsakeItems.map(async (item) => ({
        ...item,
        data: await imageDataUrl(item.art),
      })),
    ),
    Promise.all(
      achievementItems.map(async (item) => ({
        ...item,
        data: await imageDataUrl(item.art),
      })),
    ),
  ]);

  const keepsakes = keepsakeImages
    .map(
      (item) => `<figure>
        ${item.data ? `<img src="${item.data}" alt="" />` : ""}
        <figcaption>${escapeHtml(item.name)}</figcaption>
      </figure>`,
    )
    .join("");

  const achievements = achievementImages
    .map(
      (item) => `<figure>
        ${item.data ? `<img src="${item.data}" alt="" />` : ""}
        <figcaption>${escapeHtml(item.name)}</figcaption>
      </figure>`,
    )
    .join("");

  const medal = medalData
    ? `<img class="medal" src="${medalData}" alt="" />`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Everwold — Pip’s Travellers’ Journal</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 2.5rem 1rem;
    background: #efe0c4;
    color: #1e1710;
    font-family: Georgia, "Times New Roman", serif;
    line-height: 1.7;
  }
  .page {
    max-width: 760px;
    margin: 0 auto;
    padding: clamp(1.5rem, 5vw, 3.5rem);
    background: #fff8e8;
    border: 1px solid #c7a25a;
    box-shadow: 0 24px 60px rgb(0 0 0 / 18%);
  }
  .cover { text-align: center; border-bottom: 2px solid #c7a25a; padding-bottom: 2rem; }
  .medal { width: 180px; max-width: 55vw; margin: 0 auto 1rem; display: block; }
  .eyebrow { font-size: .72rem; letter-spacing: .18em; text-transform: uppercase; color: #6f6553; }
  h1 { font-size: clamp(2rem, 7vw, 3.2rem); margin: .3rem 0; letter-spacing: .02em; }
  .tagline { color: #6f6553; font-style: italic; }
  .stats { display: flex; justify-content: center; gap: 2rem; margin: 1.5rem 0 0; }
  .stats strong { display: block; font-size: 2rem; line-height: 1; }
  .stats span { font-size: .7rem; letter-spacing: .12em; text-transform: uppercase; color: #6f6553; }
  .achievement { margin-top: 1.5rem; font-size: .72rem; letter-spacing: .18em; text-transform: uppercase; color: #6f6553; }
  .achievement-name { font-size: 1.4rem; margin-top: .3rem; }
  h2 { margin: 2rem 0 .6rem; font-size: 1.35rem; }
  .meta { margin: 0; color: #6f6553; font-size: .72rem; letter-spacing: .12em; text-transform: uppercase; }
  .entry { border-top: 1px solid #d8c49e; padding-top: 1.2rem; margin-top: 1.6rem; }
  .entry:first-of-type { border-top: 0; }
  .entry p { margin: 0 0 .7rem; }
  .entry em { color: #2a241a; }
  .reflections, .collection { border-top: 2px solid #c7a25a; margin-top: 2.5rem; padding-top: 1.2rem; }
  .reflections ul { padding-left: 1.2rem; }
  .reflections li { margin-bottom: 1rem; }
  .prompt { font-weight: bold; margin: 0; }
  .chosen { margin: .2rem 0; }
  .note { margin: 0; color: #6f6553; font-style: italic; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: .8rem; }
  figure { margin: 0; text-align: center; }
  figure img { width: 100%; aspect-ratio: 1; object-fit: cover; border: 1px solid #d8c49e; }
  figcaption { font-size: .8rem; margin-top: .3rem; }
  .end { margin-top: 3rem; text-align: center; font-style: italic; color: #6f6553; }
  @media print {
    body { background: #fff; padding: 0; }
    .page { border: 0; box-shadow: none; max-width: none; }
  }
</style>
</head>
<body>
  <main class="page">
    <header class="cover">
      ${medal}
      <p class="eyebrow">${escapeHtml(completion.eyebrow)}</p>
      <h1>${escapeHtml(completion.title)}</h1>
      <p class="tagline">${escapeHtml(completion.tagline)}</p>
      <div class="stats">
        <div><strong>${completion.distanceKm}</strong><span>Kilometres</span></div>
        <div><strong>${completion.chapters}</strong><span>Chapters</span></div>
        <div><strong>${completion.acts}</strong><span>Acts</span></div>
      </div>
      <p class="achievement">Legendary achievement</p>
      <p class="achievement-name">${escapeHtml(completion.achievementName)}</p>
    </header>

    ${entries}

    ${
      reflections
        ? `<section class="reflections"><h2>Your reflections</h2><ul>${reflections}</ul></section>`
        : ""
    }

    ${
      keepsakes
        ? `<section class="collection"><h2>Keepsakes</h2><div class="grid">${keepsakes}</div></section>`
        : ""
    }

    ${
      achievements
        ? `<section class="collection"><h2>Achievements</h2><div class="grid">${achievements}</div></section>`
        : ""
    }

    <p class="end">End of Book I · Every ending holds the promise of another beginning.</p>
  </main>
</body>
</html>`;
}

function journalKey() {
  const progress = journey?.progress ?? {};
  return [
    session?.user?.id ?? "",
    progress.completedSceneIds?.length ?? 0,
    Object.keys(progress.choices ?? {}).length,
    Object.keys(progress.collectables ?? {}).length,
    progress.achievements?.length ?? 0,
  ].join(":");
}

function saveJournalBlob(html) {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "everwold-journal.html";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function downloadJournal() {
  const key = journalKey();

  // The second click happens inside a real user gesture, so the browser allows
  // the large self-contained download.
  if (preparedJournal?.key === key) {
    saveJournalBlob(preparedJournal.html);
    toast("Journal downloaded.");
    return;
  }

  const buttons = [...document.querySelectorAll("[data-journal]")];
  for (const button of buttons) {
    button.dataset.label = button.textContent;
    button.textContent = "Preparing…";
    button.disabled = true;
  }
  toast("Preparing Pip’s journal…");

  try {
    const html = await buildJournalHtml();
    preparedJournal = { key, html };
    console.info("Everwold journal bytes", html.length);
    for (const button of buttons) {
      button.dataset.journalBytes = String(html.length);
      button.textContent = "Save journal";
      button.disabled = false;
    }
    toast("Journal ready. Click Save journal.");
  } catch (error) {
    console.error(error);
    toast("Could not prepare the journal.");
    for (const button of buttons) {
      button.textContent = button.dataset.label ?? "Download journal";
      button.disabled = false;
    }
  }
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
    const next = await fetchJourney(session);
    if (next) {
      journey = next;
      localStorage.setItem(
        JOURNEY_CACHE,
        JSON.stringify({ userId: session.user.id, journey: next }),
      );
      return;
    }
  } catch (error) {
    console.warn("Journey fetch failed; trying cache", error);
  }

  try {
    const cached = JSON.parse(localStorage.getItem(JOURNEY_CACHE) ?? "null");
    if (cached?.userId === session.user.id) {
      journey = cached.journey;
      return;
    }
  } catch {
    /* ignore cache errors */
  }

  journey = null;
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

  const completeButton = target.closest("[data-complete]");
  if (completeButton) {
    handleComplete(completeButton.dataset.complete);
    return;
  }

  const optionButton = target.closest("[data-option-id]");
  if (optionButton) {
    handleChoice(optionButton.dataset.choiceId, optionButton.dataset.optionId);
    return;
  }

  const authButton = target.closest("[data-auth]");
  if (authButton) {
    openAuth(authButton.dataset.auth);
    return;
  }

  if (target.closest("[data-journal]")) {
    downloadJournal();
    return;
  }

  const chapterToggle = target.closest("[data-toggle-chapters]");
  if (chapterToggle) {
    showAllChapters = !showAllChapters;
    const list = chapterToggle.previousElementSibling;
    if (list instanceof HTMLElement) {
      list.classList.toggle("is-expanded", showAllChapters);
      list.classList.toggle("is-collapsed", !showAllChapters);
    }
    chapterToggle.setAttribute("aria-expanded", String(showAllChapters));
    const chapters = content.scenes.filter((scene) => scene.type === "chapter");
    chapterToggle.textContent = showAllChapters
      ? "Show fewer chapters"
      : `Show all ${chapters.length} chapters`;
    return;
  }

  if (target.closest("[data-home]")) {
    goHome();
  }
});

rewardContinue?.addEventListener("click", advanceReward);
rewardDialog?.addEventListener("cancel", (event) => {
  event.preventDefault();
  advanceReward();
});
rewardDialog?.addEventListener("close", () => {
  if (rewardResolve) finishRewards();
});

window.addEventListener("scroll", () => {
  updateReadingProgress();
  updateSectionNav();
}, { passive: true });
window.addEventListener("resize", () => {
  updateReadingProgress();
  centerMapOnCurrent();
  updateSectionNav();
});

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
  for (const item of content.collectables) collectableById.set(item.id, item);
  for (const item of content.achievements) achievementById.set(item.id, item);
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
    const completedSceneIds = content.scenes
      .filter((scene) => scene.distanceKm != null && scene.distanceKm <= km)
      .map((scene) => scene.id);
    if (sceneById.has("EW_B01_PROLOGUE")) {
      completedSceneIds.push("EW_B01_PROLOGUE");
    }

    const choices = {};
    for (const choice of content.choices ?? []) {
      if (
        choice.distanceKm != null &&
        choice.distanceKm <= km &&
        choice.options?.length
      ) {
        choices[choice.id] = choice.options[0].id;
      }
    }

    const collectables = {};
    for (const item of content.collectables ?? []) {
      if (item.distanceKm == null || item.distanceKm > km) continue;
      let status = "held";
      if (item.transition?.sceneId) {
        const transitionScene = sceneById.get(item.transition.sceneId);
        if (
          transitionScene?.distanceKm != null &&
          km >= transitionScene.distanceKm
        ) {
          status = item.transition.status;
        }
      }
      collectables[item.id] = {
        status,
        grantedAt: "2026-12-01T00:00:00Z",
        transitionedAt: status === "held" ? null : "2026-12-01T00:00:00Z",
      };
    }

    const achievements = (content.achievements ?? [])
      .filter((item) => {
        const rule = item.rule ?? {};
        if (rule.all_completed_milestones) {
          return rule.all_completed_milestones.every((id) =>
            completedSceneIds.includes(id),
          );
        }
        if (rule.all_discovered_collectables) {
          return rule.all_discovered_collectables.every(
            (id) => collectables[id],
          );
        }
        if (rule.collectable_status) {
          return (
            collectables[rule.collectable_status.id]?.status ===
            rule.collectable_status.status
          );
        }
        if (rule.minimum_saved_choice_reflections) {
          return (
            Object.keys(choices).length >=
            rule.minimum_saved_choice_reflections
          );
        }
        return false;
      })
      .map((item) => item.id);

    const today = new Date().toISOString().slice(0, 10);
    const recentActivities = [];
    if (km > 0) {
      const weekTotal = Math.min(km, 24);
      const shares = [0.4, 0.3, 0.2, 0.1];
      const names = ["Morning run", "Evening walk", "River loop", "Woodland trail"];
      let remaining = weekTotal;
      shares.forEach((share, index) => {
        const distance =
          index === shares.length - 1
            ? Math.round(remaining * 10) / 10
            : Math.round(weekTotal * share * 10) / 10;
        remaining = Math.round((remaining - distance) * 10) / 10;
        if (distance > 0) {
          recentActivities.push({
            id: `demo-${index}`,
            date: today,
            sport: "foot",
            type: index % 2 ? "Walk" : "Run",
            name: names[index],
            km: distance,
            movingS: Math.round(distance * 360),
            ascentM: Math.round(distance * 8),
          });
        }
      });
    }

    session = {
      user: {
        email: "demo@everwold.local",
        user_metadata: { display_name: "Scott" },
      },
    };
    journey = {
      demo: true,
      today,
      athlete: { name: "Scott" },
      journey: {
        startDate: "2026-12-01",
        km,
        goalKm: 500,
        sports: "foot",
      },
      strava: { linked: true },
      recentActivities,
      progress: {
        completedSceneIds,
        unlockedSceneIds: completedSceneIds,
        choices,
        collectables,
        achievements,
      },
    };

    const previewScene = params.get("preview");
    if (previewScene && sceneById.has(previewScene)) {
      view = "reader";
      sceneId = previewScene;
    }
    if (params.get("completion") === "1") {
      view = "completion";
    }

    render();
    return;
  }

  const preview = params.get("preview");
  if (preview && local && sceneById.has(preview)) {
    view = "reader";
    sceneId = preview;
  }

  if (local && params.get("completion") === "1") {
    view = "completion";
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
