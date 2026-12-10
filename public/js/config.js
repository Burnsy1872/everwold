/**
 * Public browser configuration.
 *
 * The Supabase publishable key and the Strava client ID are public by design.
 * The Strava client secret and the Supabase service_role key must never appear
 * in this file or in any browser bundle.
 *
 * Fill these in after creating the new Supabase project and Strava API app.
 * See SETUP.md.
 */

export const SUPABASE_URL = "https://xmmprtmtjikfdmabdumo.supabase.co";

export const SUPABASE_ANON_KEY = "sb_publishable_z6_qEflAcqgc6C63PI05KA_ephvE7EO";

export const STRAVA_CLIENT_ID = "YOUR_STRAVA_CLIENT_ID";

export const STRAVA_READY = !STRAVA_CLIENT_ID.startsWith("YOUR_");

export const APP_NAME = "Everwold";

/** The journey goal is content, not a UI constant; this is only a fallback. */
export const FALLBACK_GOAL_KM = 500;
