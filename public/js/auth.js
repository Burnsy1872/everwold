/**
 * Browser auth. Wraps Supabase Auth so the rest of the app never touches it.
 *
 * Email + password for v1. Password recovery sends the athlete to /reset via
 * Supabase's recovery link. Transactional email needs production SMTP.
 *
 * Supabase's "Confirm email" setting must be OFF for instant sign-up during
 * the beta. Turn it on before public launch.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js?v=33";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export async function currentSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

export function onAuth(callback) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) =>
    callback(session),
  );
  return () => data.subscription.unsubscribe();
}

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error) throw error;
  return data.session;
}

export async function sendPasswordReset(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${location.origin}/reset`,
  });
  if (error) throw error;
}

export async function signUp(email, password, displayName) {
  // Send the browser's local date so the journey starts "today" for the
  // athlete, not tomorrow UTC.
  const journeyStart = new Date().toLocaleDateString("en-CA");

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        display_name: displayName || undefined,
        journey_start: journeyStart,
      },
    },
  });
  if (error) throw error;
  return data.session;
}

export async function signOutUser() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

/** Remove the Supabase auth token without calling the auth server. */
export function clearLocalSession() {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("sb-") && key.endsWith("-auth-token")) {
      localStorage.removeItem(key);
    }
  }
}

export function displayName(session) {
  return (
    session?.user?.user_metadata?.display_name ||
    session?.user?.email?.split("@")[0] ||
    "traveller"
  );
}
