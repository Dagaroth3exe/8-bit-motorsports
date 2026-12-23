// ---------------------------------------------------------------- account (Supabase)
// Free email/password sign-in, so a favourite team/driver follows you across devices
// instead of living only in this browser's localStorage. Fill in the two values below
// from your Supabase project (Project Settings -> API) - both are meant to be public,
// client-side values; the `profiles` table's row-level-security policies (see
// supabase_setup.sql) are what actually keep one person's data away from another's.
// Leave them blank and the app behaves exactly as before - this is fully optional.
const SUPABASE_URL = "";
const SUPABASE_ANON_KEY = "";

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
