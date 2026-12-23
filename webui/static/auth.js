// ---------------------------------------------------------------- account (Supabase)
// Free email/password + Google sign-in, so a favourite team/driver follows you across
// devices instead of living only in this browser's localStorage. Fill in the two values
// below from your Supabase project (Project Settings -> API) - both are meant to be
// public, client-side values; the `profiles` table's row-level-security policies (see
// supabase/migrations/) are what actually keep one person's data away from another's.
// Leave them blank and the app behaves exactly as before - this is fully optional.
// Google sign-in also needs the Google provider turned on in the Supabase dashboard
// (Authentication -> Providers -> Google) with a Google OAuth client id/secret - that's
// a manual step outside this repo, same as this file's two blank values used to be.
const SUPABASE_URL = "https://hymzsegyrlsvtkvssvee.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_8w9fBjQ7VuSNfKrfxguG7A_85jSmDrs";

const sb = (SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

let currentUser = null;

async function initAuth() {
  if (!sb) return;
  const { data: { session } } = await sb.auth.getSession();
  currentUser = session && session.user || null;
  if (currentUser) await loadProfile();
  renderAccountBox();
  sb.auth.onAuthStateChange(async (_event, session) => {
    currentUser = session && session.user || null;
    if (currentUser) await loadProfile();
    renderAccountBox();
  });
}

// Pulls this account's saved favourite (if any) down to this device; if the account has
// none yet but this browser already picked one, push that up instead of losing it.
async function loadProfile() {
  const { data, error } = await sb.from("profiles")
    .select("favorite_team, favorite_driver").eq("id", currentUser.id).maybeSingle();
  if (error) { console.error("profile load failed:", error.message); return; }
  if (data && data.favorite_driver) {
    S.fav = { team: data.favorite_team, driver: data.favorite_driver };
    store.set("f1w.fav", S.fav);
    applyTheme(); renderDashboard();
  } else if (S.fav) {
    await saveProfile();
  }
}

// One row per valid Lights Out attempt (reaction time in whole milliseconds), feeding
// a future leaderboard. Silently does nothing when signed out - the game itself still
// works either way, this only adds the account-tied history on top.
async function saveLightsScore(reactionSeconds) {
  if (!sb || !currentUser) return;
  const { error } = await sb.from("lights_scores")
    .insert({ user_id: currentUser.id, reaction_ms: Math.round(reactionSeconds * 1000) });
  if (error) console.error("score save failed:", error.message);
}

async function saveProfile() {
  if (!sb || !currentUser || !S.fav) return;
  const { error } = await sb.from("profiles").upsert({
    id: currentUser.id, favorite_team: S.fav.team, favorite_driver: S.fav.driver,
    updated_at: new Date().toISOString(),
  });
  if (error) console.error("profile save failed:", error.message);
}

function renderAccountBox() {
  const box = $("#accountBox"); if (!box) return;
  box.innerHTML = "";
  if (!sb) return;        // not configured - no account UI at all
  if (currentUser) {
    box.append(
      el("span", { class: "account-email" }, currentUser.email),
      el("button", { class: "box-btn", type: "button", onclick: signOutNow }, "Sign out"));
  } else {
    box.append(el("button", { class: "box-btn", type: "button", onclick: openAuthModal }, "Sign in"));
  }
}

function authForm(mode) {
  const email = el("input", { type: "email", placeholder: "Email", autocomplete: "email", required: true });
  const password = el("input", {
    type: "password", placeholder: "Password", required: true, minlength: 6,
    autocomplete: mode === "signin" ? "current-password" : "new-password",
  });
  const msg = el("p", { class: "small auth-msg" });
  const switchLink = el("button", {
    type: "button", class: "link",
    onclick: () => openModal(authForm(mode === "signin" ? "signup" : "signin")),
  }, mode === "signin" ? "Need an account? Sign up" : "Already have one? Sign in");
  const form = el("form", { class: "auth-form" },
    el("h2", {}, mode === "signin" ? "Sign in" : "Create an account"),
    el("button", { type: "button", class: "btn-sec auth-google-btn", onclick: signInWithGoogle },
      googleIcon(), "Continue with Google"),
    el("div", { class: "auth-divider" }, el("span", {}, "or")),
    el("label", { class: "sr-only", for: "authEmail" }, "Email"),
    Object.assign(email, { id: "authEmail" }),
    el("label", { class: "sr-only", for: "authPass" }, "Password"),
    Object.assign(password, { id: "authPass" }),
    el("button", { class: "btn-play", type: "submit" }, mode === "signin" ? "Sign in" : "Sign up"),
    msg, switchLink);
  form.onsubmit = async (e) => {
    e.preventDefault();
    msg.textContent = "Working...";
    const { error } = mode === "signin"
      ? await sb.auth.signInWithPassword({ email: email.value.trim(), password: password.value })
      : await sb.auth.signUp({ email: email.value.trim(), password: password.value });
    if (error) { msg.textContent = error.message; return; }
    if (mode === "signup") { msg.textContent = "Check your email to confirm, then sign in."; return; }
    closeModal();
  };
  return form;
}

function openAuthModal() { openModal(authForm("signin")); }

async function signOutNow() {
  if (!sb) return;
  await sb.auth.signOut();
}

// Full-page redirect to Google, then back to this same page once Google (and then
// Supabase) hands back a session - onAuthStateChange in initAuth() picks it up from there.
async function signInWithGoogle() {
  if (!sb) return;
  await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.href } });
}

function googleIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 48 48"); svg.setAttribute("width", "18"); svg.setAttribute("height", "18");
  svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
  svg.innerHTML =
    '<path fill="#FFC107" d="M43.6 20.5h-1.9V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.1 8 3l5.7-5.7C34.6 6 29.6 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.5z"/>' +
    '<path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.6 15.9 18.9 13 24 13c3.1 0 5.8 1.1 8 3l5.7-5.7C34.6 6 29.6 4 24 4c-7.4 0-13.8 4.2-17 10.3z"/>' +
    '<path fill="#4CAF50" d="M24 44c5.5 0 10.4-1.9 14.3-5.1l-6.6-5.6C29.6 34.9 26.9 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.9 39.7 16.4 44 24 44z"/>' +
    '<path fill="#1976D2" d="M43.6 20.5H24v8h11.3c-.8 2.2-2.2 4-4.1 5.3l6.6 5.6C41.4 36.4 44 30.7 44 24c0-1.3-.1-2.7-.4-3.5z"/>';
  return svg;
}
