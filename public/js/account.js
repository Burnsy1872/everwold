/**
 * The account bar, sign-in dialog and Strava connection.
 *
 * Mounts into #account and reports session changes through onChange. It does
 * not render the story; app.js owns that.
 */

import {
  clearLocalSession,
  currentSession,
  displayName,
  onAuth,
  signIn,
  signOutUser,
  signUp,
} from "./auth.js?v=10";
import {
  deleteAccount,
  disconnectStrava,
  fetchJourney,
  linkStatus,
  startStravaLink,
  syncStrava,
} from "./strava.js?v=10";
import { STRAVA_READY } from "./config.js?v=10";

const root = document.getElementById("account");
const authDialog = document.getElementById("auth-dialog");
const authForm = document.getElementById("auth-form");
const authTitle = document.getElementById("auth-title");
const authNote = document.getElementById("auth-note");
const authEmail = document.getElementById("auth-email");
const authPassword = document.getElementById("auth-password");
const authName = document.getElementById("auth-name");
const authNameField = document.getElementById("auth-name-field");
const authError = document.getElementById("auth-error");
const authSubmit = document.getElementById("auth-submit");
const authSwitch = document.getElementById("auth-switch");
const authCancel = document.getElementById("auth-cancel");

const accountDialog = document.getElementById("account-dialog");
const accountSummary = document.getElementById("account-summary");
const accountClose = document.getElementById("account-close");
const accountSignout = document.getElementById("account-signout");
const accountDelete = document.getElementById("account-delete");
const journeyStatus = document.getElementById("journey-status");
const stravaStatus = document.getElementById("strava-status");
const stravaConnect = document.getElementById("strava-connect");
const stravaSync = document.getElementById("strava-sync");
const stravaDisconnect = document.getElementById("strava-disconnect");
const stravaNote = document.getElementById("strava-note");
const toastEl = document.getElementById("toast");

let session = null;
let mode = "signin";
let busy = false;

export function toast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toastEl.hidden = true;
  }, 5000);
}

function setMode(next) {
  mode = next;
  const signingIn = mode === "signin";
  authTitle.textContent = signingIn ? "Sign in" : "Create an account";
  authSubmit.textContent = signingIn ? "Sign in" : "Create account";
  authSwitch.textContent = signingIn
    ? "Need an account? Create one"
    : "Already have an account? Sign in";
  authNameField.hidden = signingIn;
  authPassword.autocomplete = signingIn ? "current-password" : "new-password";
  authError.textContent = "";
}

export function openAuth(nextMode = "signin") {
  setMode(nextMode);
  authEmail.value = "";
  authPassword.value = "";
  authName.value = "";
  if (typeof authDialog.showModal === "function") authDialog.showModal();
  else authDialog.setAttribute("open", "");
}

function closeAuth() {
  authDialog.close();
}

function renderHeader() {
  root.replaceChildren();

  if (!session) {
    const button = document.createElement("button");
    button.className = "button subtle";
    button.type = "button";
    button.textContent = "Sign in";
    button.addEventListener("click", () => openAuth("signin"));
    root.append(button);
    return;
  }

  const button = document.createElement("button");
  button.className = "account-button";
  button.type = "button";
  button.setAttribute("aria-haspopup", "dialog");
  button.textContent = displayName(session);
  button.addEventListener("click", () => openAccount());
  root.append(button);
}

function renderAccountDetails() {
  if (!session) return;
  accountSummary.textContent = `Signed in as ${displayName(session)} · ${session.user.email ?? ""}`;
  journeyStatus.textContent = "Loading your journey…";
  stravaStatus.textContent = "Checking Strava…";
  stravaConnect.hidden = true;
  stravaSync.hidden = true;
  stravaDisconnect.hidden = true;
  stravaNote.textContent = "Read-only access to your activities. Everwold never posts to Strava.";

  Promise.all([linkStatus(session), fetchJourney(session)])
    .then(([link, journey]) => {
      if (!STRAVA_READY) {
        stravaStatus.textContent = "Strava is not configured yet.";
        stravaConnect.hidden = true;
        stravaSync.hidden = true;
        stravaDisconnect.hidden = true;
        stravaNote.textContent =
          "Add the new Strava client ID when the API app is ready.";
      } else if (link && !link.deauthorized_at) {
        stravaStatus.textContent = link.athlete_name
          ? `Connected as ${link.athlete_name}`
          : "Connected";
        stravaConnect.hidden = true;
        stravaSync.hidden = false;
        stravaDisconnect.hidden = false;
        stravaNote.textContent = link.last_sync_at
          ? `Last synced ${new Date(link.last_sync_at).toLocaleString()}.`
          : "No sync yet. Your next run or walk will appear shortly.";
      } else {
        stravaStatus.textContent = "Not connected";
        stravaConnect.hidden = false;
        stravaSync.hidden = true;
        stravaDisconnect.hidden = true;
      }

      if (journey?.journey) {
        const km = Number(journey.journey.km ?? 0);
        journeyStatus.textContent =
          `Started ${journey.journey.startDate} · ${km.toFixed(1)} km of ${journey.journey.goalKm} km`;
      } else {
        journeyStatus.textContent = "Journey not found. Try signing out and back in.";
      }
    })
    .catch((error) => {
      journeyStatus.textContent = "Could not load your journey.";
      stravaStatus.textContent = "Could not check Strava.";
      console.error(error);
    });
}

export async function openAccount() {
  renderAccountDetails();
  if (typeof accountDialog.showModal === "function") accountDialog.showModal();
  else accountDialog.setAttribute("open", "");
}

async function maybeSync(session) {
  if (!session) return false;
  const link = await linkStatus(session);
  if (!link || link.deauthorized_at) return false;

  const stale =
    !link.last_sync_at ||
    Date.now() - Date.parse(link.last_sync_at) > 15 * 60 * 1000;
  if (!stale) return false;

  await syncStrava(session);
  return true;
}

async function submitAuth(event) {
  event.preventDefault();
  if (busy) return;

  busy = true;
  authSubmit.disabled = true;
  authError.textContent = "";

  try {
    const email = authEmail.value.trim();
    const password = authPassword.value;
    const name = authName.value.trim();

    if (mode === "signup") {
      const next = await signUp(email, password, name);
      if (!next) {
        authError.textContent =
          "Account created. Check your email to confirm it, then sign in.";
        setMode("signin");
        return;
      }
      session = next;
      toast("Welcome to Everwold.");
    } else {
      session = await signIn(email, password);
      toast("Welcome back.");
    }

    closeAuth();
    renderHeader();
    notify();
  } catch (error) {
    authError.textContent = error?.message ?? "Something went wrong.";
  } finally {
    busy = false;
    authSubmit.disabled = false;
  }
}

let onChange = () => {};
function notify() {
  onChange(session);
}

export async function mountAccount(callback) {
  onChange = callback ?? (() => {});

  authForm.addEventListener("submit", submitAuth);
  authSwitch.addEventListener("click", () =>
    setMode(mode === "signin" ? "signup" : "signin"),
  );
  authCancel.addEventListener("click", closeAuth);

  accountClose.addEventListener("click", () => accountDialog.close());
  accountSignout.addEventListener("click", async () => {
    await signOutUser();
    session = null;
    accountDialog.close();
    renderHeader();
    notify();
    toast("Signed out.");
  });

  accountDelete.addEventListener("click", async () => {
    if (!session) return;
    if (
      !confirm(
        "Delete your Everwold account? This removes your journey, activities and progress permanently.",
      )
    ) {
      return;
    }
    if (!confirm("Last check: this cannot be undone. Delete everything?")) return;
    try {
      await deleteAccount(session);
      clearLocalSession();
      session = null;
      accountDialog.close();
      renderHeader();
      notify();
      toast("Account deleted.");
    } catch (error) {
      toast(error?.message ?? "Could not delete the account.");
    }
  });

  stravaConnect.addEventListener("click", async () => {
    if (!session) return openAuth("signin");
    try {
      await startStravaLink(session);
    } catch (error) {
      toast(error?.message ?? "Could not start Strava linking.");
    }
  });

  stravaSync.addEventListener("click", async () => {
    if (!session) return;
    stravaSync.disabled = true;
    try {
      const result = await syncStrava(session);
      toast(
        result
          ? `Synced ${result.synced ?? 0} activities.`
          : "Strava sync failed.",
      );
      renderAccountDetails();
      notify();
    } catch (error) {
      toast(error?.message ?? "Strava sync failed.");
    } finally {
      stravaSync.disabled = false;
    }
  });

  stravaDisconnect.addEventListener("click", async () => {
    if (!session) return;
    if (!confirm("Disconnect Strava? Your journey stays, but new activities stop syncing.")) {
      return;
    }
    try {
      await disconnectStrava(session);
      toast("Strava disconnected.");
      renderAccountDetails();
      notify();
    } catch (error) {
      toast(error?.message ?? "Could not disconnect Strava.");
    }
  });

  const params = new URLSearchParams(location.search);
  const strava = params.get("strava");
  const linkedNow = strava === "linked";
  if (strava) {
    const messages = {
      linked: "Strava connected.",
      denied: "Strava connection was cancelled.",
      missing: "Strava did not return a code.",
      bad_state: "That Strava link expired. Try again.",
      expired: "That Strava link expired. Try again.",
      exchange_failed: "Strava could not complete the connection.",
    };
    toast(messages[strava] ?? "Strava connection finished.");
    params.delete("strava");
    const query = params.toString();
    history.replaceState(null, "", `${location.pathname}${query ? `?${query}` : ""}`);
  }

  session = await currentSession();
  renderHeader();
  notify();

  if (linkedNow && session) {
    toast("Strava connected. Syncing…");
    syncStrava(session)
      .then((result) => {
        toast(
          result
            ? `Strava connected. ${result.synced ?? 0} activities synced.`
            : "Strava connected, but sync failed.",
        );
        notify();
      })
      .catch(() => toast("Strava connected, but sync failed."));
  }

  if (!linkedNow) {
    maybeSync(session)
      .then((didSync) => {
        if (didSync) notify();
      })
      .catch((error) => console.warn("Strava sync on open failed", error));
  }

  onAuth((next) => {
    session = next;
    renderHeader();
    notify();
  });

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.dataset.openAuth === "signin") openAuth("signin");
    if (target.dataset.openAuth === "signup") openAuth("signup");
  });

  return { getSession: () => session };
}
