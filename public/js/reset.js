/**
 * Password recovery page.
 *
 * Supabase sends the athlete here with a recovery token in the URL. The SDK
 * detects that token and gives us a temporary session; this page then updates
 * the password and signs the session out.
 */

import { supabase } from "./auth.js?v=33";

const intro = document.getElementById("reset-intro");
const form = document.getElementById("reset-form");
const password = document.getElementById("reset-password");
const confirm = document.getElementById("reset-confirm");
const errorEl = document.getElementById("reset-error");
const submit = document.getElementById("reset-submit");
const message = document.getElementById("reset-message");

function showMessage(html) {
  intro.hidden = true;
  form.hidden = true;
  message.hidden = false;
  message.innerHTML = html;
}

function showError(text) {
  errorEl.textContent = text;
}

async function boot() {
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));

  if (hash.get("error")) {
    showMessage(
      "This reset link is invalid or has expired. Request a new one from the sign-in screen.",
    );
    return;
  }

  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) {
      showMessage(
        "This reset link is invalid or has expired. Request a new one from the sign-in screen.",
      );
      return;
    }

    intro.textContent = "Choose a new password for your Everwold account.";
    form.hidden = false;
    password.focus();
  } catch {
    showMessage(
      "This reset link is invalid or has expired. Request a new one from the sign-in screen.",
    );
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  showError("");

  const next = password.value;
  if (next.length < 8) {
    showError("Use at least 8 characters.");
    return;
  }
  if (next !== confirm.value) {
    showError("The passwords do not match.");
    return;
  }

  submit.disabled = true;
  submit.textContent = "Updating…";

  try {
    const { error } = await supabase.auth.updateUser({ password: next });
    if (error) throw error;

    try {
      await supabase.auth.signOut();
    } catch {
      // The password is already changed; a stale session is not worth blocking on.
    }

    showMessage(
      `<p>Your password has been updated.</p><p><a href="./">Sign in with your new password</a></p>`,
    );
  } catch (error) {
    showError(error?.message ?? "Could not update the password. Try again.");
    submit.disabled = false;
    submit.textContent = "Update password";
  }
});

boot();
