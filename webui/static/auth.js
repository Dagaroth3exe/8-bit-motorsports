// ---------------------------------------------------------------- account (Supabase)
// Free email/password + Google sign-in, so a favourite team/driver follows you across
// devices instead of living only in this browser's localStorage. Fill in the two values
// below from your Supabase project (Project Settings -> API) - both are meant to be
// public, client-side values; the `profiles` table's row-level-security policies (see
// supabase/migrations/) are what actually keep one person's data away from another's.
// The site opens on the sign-in page (the "gate" below) and shows the app once there's a
// session. Leave the two values blank and there is no gate: the app opens straight away.
// The gate is a front door, not a lock: the pages and /api data behind it are still public.
// Google sign-in also needs the Google provider turned on in the Supabase dashboard
// (Authentication -> Providers -> Google) with a Google OAuth client id/secret - that's
// a manual step outside this repo, same as this file's two blank values used to be.
const SUPABASE_URL = "https://hymzsegyrlsvtkvssvee.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_8w9fBjQ7VuSNfKrfxguG7A_85jSmDrs";

const sb = (SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

let currentUser = null;

// ---- the gate: index.html starts with it up (body.gated), so the app never flashes first

// Runs as soon as the page loads, without waiting for the app's own data.
async function initGate() {
  if (!sb) return openGate();
  const problem = new URLSearchParams(location.hash.slice(1) || location.search).get("error_description");   // Google said no
  let session = null;
  try { ({ data: { session } } = await sb.auth.getSession()); } catch (e) { console.error("session check failed:", e); }
  if (session) openGate(); else showGate(problem);
}

function showGate(problem) {
  document.body.classList.add("gated");
  closeModal();
  setGate(authForm("signin", "", true));
  if (problem) $("#authMsg").textContent = problem;
  if (matchMedia("(pointer: fine)").matches) $("#authEmail").focus();   // on touch this would throw the keyboard up
}

function setGate(node) { $("#gate").replaceChildren(node); }

function openGate() {
  document.body.classList.remove("gated");
  $("#gate").replaceChildren();
}

async function initAuth() {
  if (!sb) return;
  const { data: { session } } = await sb.auth.getSession();
  currentUser = session && session.user || null;
  if (currentUser) await loadProfile();
  renderAccountBox();
  // Supabase can hold its auth lock while this callback runs, so awaiting another Supabase
  // call in here can hang the sign-in itself. Load the profile just after instead.
  sb.auth.onAuthStateChange((event, session) => {
    currentUser = session && session.user || null;
    renderAccountBox();
    if (event === "SIGNED_OUT") showGate();
    if (currentUser) setTimeout(() => { if (currentUser) loadProfile(); }, 0);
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

// One row per valid Lights Out attempt (reaction time in whole milliseconds), feeding the
// leaderboard. Silently does nothing when signed out - the game itself still works either
// way, this only adds the account-tied history on top. Under 0.1 s is a jump start.
async function saveLightsScore(reactionSeconds) {
  if (!sb || !currentUser || reactionSeconds < 0.1) return;
  const { error } = await sb.from("lights_scores")
    .insert({ user_id: currentUser.id, reaction_ms: Math.round(reactionSeconds * 1000) });
  if (error) console.error("score save failed:", error.message);
}

// Everyone's best time, fastest first: [{ place, name, team, best_ms, is_me }]. Throws if it can't.
// See supabase/migrations/20261224010000_lights_leaderboard.sql.
async function fetchLightsBoard() {
  const { data, error } = await sb.rpc("lights_leaderboard");
  if (error) throw error;
  return data;
}

// The public name on the leaderboard. Returns what went wrong, or null.
async function savePlayerName(name) {
  if (!currentUser) return "Sign in first.";
  const { error } = await sb.from("profiles").upsert({ id: currentUser.id, player_name: name, updated_at: new Date().toISOString() });
  if (!error) return null;
  if (error.code === "23505") return "Someone already has that name. Try another.";
  if (error.code === "23514") return "Use 3 to 16 letters, numbers or spaces.";
  console.error("name save failed:", error.message);
  return "Couldn't save your name. Try again.";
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
  renderAccountMenu();
  const box = $("#accountBox"); if (!box) return;
  box.innerHTML = "";
  if (!currentUser) return;
  box.append(
    el("span", { class: "account-email" }, currentUser.email),
    el("button", { class: "box-btn", type: "button", title: currentUser.email, onclick: signOutNow }, "Sign out"));
}

// The same thing for phones and tablets, as a row in the slide-out menu (built in setupAppMode).
function renderAccountMenu() {
  const box = $("#accountMenu"); if (!box) return;
  box.innerHTML = "";
  if (!currentUser) return;
  box.append(el("span", { class: "account-email" }, currentUser.email),
    el("button", { type: "button", class: "am-item small", onclick: () => { closeAppMenu(); signOutNow(); } },
      icon("person"), el("span", {}, "Sign out")));
}

// The site's own wordmark above the form. On first open the letters step into place one by
// one; after that a faint glint runs along them now and then (all in style.css).
function authLogo(intro) {
  const text = "8-BIT MOTORSPORTS.";
  return el("div", { class: "auth-logo" + (intro ? " intro" : ""), role: "img", "aria-label": "8-bit Motorsports" },
    [...text].map((ch, i) => el("span", { class: i < 5 ? "mark" : "", style: `--i:${i}`, "aria-hidden": "true" }, ch === " " ? "\u00a0" : ch)));
}

function authError(error) {
  const m = (error && error.message) || "";
  if (/invalid login credentials/i.test(m)) return "That email and password don't match. Check them and try again.";
  if (/email not confirmed/i.test(m)) return "Confirm your email first. The link is in the message we sent you.";
  if (/already registered/i.test(m)) return "That email already has an account. Sign in instead.";
  if (/rate limit|too many/i.test(m)) return "Too many tries. Wait a minute, then try again.";
  if (/fetch|network/i.test(m)) return "Couldn't reach the server. Check your connection and try again.";
  return m || "Something went wrong. Try again.";
}

function authForm(mode, startEmail = "", intro = false) {
  const signin = mode === "signin";
  let sending = false;
  const email = el("input", { id: "authEmail", type: "email", autocomplete: "email", "aria-describedby": "authMsg" });
  email.value = startEmail;
  const password = el("input", { id: "authPass", type: "password", "aria-describedby": "authMsg",
    autocomplete: signin ? "current-password" : "new-password" });
  const emailOk = () => email.value.trim() !== "" && email.validity.valid;
  const passOk = () => password.value.length >= 6;

  const msg = el("p", { id: "authMsg", class: "auth-msg", role: "alert" });
  const show = el("button", { class: "auth-show", type: "button", "aria-pressed": "false", "aria-label": "Show password",
    onclick: () => {
      const on = password.type === "password";
      password.type = on ? "text" : "password";
      show.textContent = on ? "Hide" : "Show"; show.setAttribute("aria-pressed", String(on));
    } }, "Show");
  const label = signin ? "Sign in" : "Create account";
  const submit = el("button", { class: "btn-play auth-submit", type: "submit" }, label);
  const google = el("button", { type: "button", class: "btn-sec auth-google-btn" }, googleIcon(), "Continue with Google");

  const fail = (text, field) => {
    msg.textContent = text;
    if (field) { field.setAttribute("aria-invalid", "true"); field.focus(); }
    vibrate(ERR_BUZZ);
  };
  const clear = () => { msg.textContent = ""; [email, password].forEach(i => i.removeAttribute("aria-invalid")); };
  const busy = (on, text) => {
    sending = on;
    [submit, google, email, password].forEach(b => (b.disabled = on));
    submit.textContent = on && text ? text : label;
  };
  email.oninput = password.oninput = clear;

  google.onclick = async () => {
    clear(); busy(true);
    const error = await signInWithGoogle();       // on success the page leaves for Google
    if (error) { busy(false); fail(authError(error)); }
  };

  const form = el("form", { class: "auth-form", novalidate: "" },
    el("h2", {}, signin ? "Sign in" : "Create your account"),
    el("p", { class: "auth-sub" }, "Your team and driver follow you to any device."),
    google,
    el("div", { class: "auth-divider" }, el("span", {}, "or")),
    el("div", { class: "auth-field" }, el("label", { for: "authEmail" }, "Email"), email),
    el("div", { class: "auth-field" }, el("label", { for: "authPass" }, "Password"),
      el("div", { class: "auth-pass" }, password, show),
      signin ? null : el("small", {}, "At least 6 characters")),
    msg, submit,
    el("p", { class: "auth-switch" }, signin ? "New here? " : "Already have an account? ",
      el("button", { type: "button", class: "link",
        onclick: () => setGate(authForm(signin ? "signup" : "signin", email.value.trim())) },
        signin ? "Create an account" : "Sign in")));

  form.onsubmit = async (e) => {
    e.preventDefault();
    if (sending) return;
    clear();
    if (!emailOk()) return fail("Enter a valid email address.", email);
    if (!password.value) return fail("Enter your password.", password);
    if (!signin && !passOk()) return fail("Use at least 6 characters for your password.", password);
    busy(true, signin ? "Signing in..." : "Creating account...");
    const creds = { email: email.value.trim(), password: password.value };
    let data, error;
    try {
      ({ data, error } = signin ? await sb.auth.signInWithPassword(creds) : await sb.auth.signUp(creds));
    } catch (err) { error = err; }
    if (error) { busy(false); return fail(authError(error)); }
    if (!data.session) { form.replaceWith(authCheckEmail(creds.email)); return; }   // needs confirming by email
    vibrate(OK_PULSE); beep(988);
    openGate();
  };
  return el("div", { class: "auth" }, authLogo(intro), form);
}

function authCheckEmail(address) {
  return el("div", { class: "auth-form", role: "status" },
    el("h2", {}, "Check your email"),
    el("p", { class: "auth-sub" }, "We sent a confirmation link to ", el("b", {}, address), ". Open it, then sign in here."),
    el("button", { class: "btn-play auth-submit", type: "button", onclick: () => setGate(authForm("signin", address)) }, "Back to sign in"));
}

async function signOutNow() {
  if (!sb) return;
  await sb.auth.signOut();
}

// Full-page redirect to Google, then back to this same page once Google (and then
// Supabase) hands back a session - onAuthStateChange in initAuth() picks it up from there.
// Returns the error if it couldn't even start.
// Not location.href: a login leaves a bare "#" on the address, and sending that along makes the
// next login come back as "##access_token=...", which Supabase doesn't recognise.
async function signInWithGoogle() {
  if (!sb) return null;
  try {
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
    return error;
  } catch (err) { return err; }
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
