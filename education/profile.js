/* ============================================================
   PUMEKA EDUCATION — PROFILE PAGE
   Reads existing student_profiles + student_subscriptions.
   No DB changes. No new tables. No edge functions.
   ============================================================ */

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* ============================================================
   HELPERS (same as dashboard.js — small duplication, low risk)
   ============================================================ */

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}

function formatDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d)) return "";
  return d.toLocaleDateString("en-UG", { day: "numeric", month: "short", year: "numeric" });
}

function formatUGX(amount) {
  return "UGX " + Number(amount).toLocaleString("en-UG");
}

function isActive(sub) {
  if (sub.status !== "active") return false;
  const now = Date.now();
  if (sub.starts_at && new Date(sub.starts_at).getTime() > now) return false;
  if (sub.ends_at && new Date(sub.ends_at).getTime() <= now) return false;
  return true;
}

function normalizeStatus(sub) {
  let s = sub.status || "pending";
  if (s === "active" && sub.ends_at && new Date(sub.ends_at).getTime() <= Date.now()) s = "expired";
  if (s === "active" && sub.starts_at && new Date(sub.starts_at).getTime() > Date.now()) s = "pending";
  return s;
}

function statusMeta(status) {
  switch (status) {
    case "active":  return { label: "Active", cls: "badge-active" };
    case "expired": return { label: "Expired", cls: "badge-expired" };
    default:        return { label: "Pending", cls: "badge-pending" };
  }
}

/* ============================================================
   STATE + DOM
   ============================================================ */

const state = { user: null, profile: null, subscriptions: [] };

const $ = id => document.getElementById(id);

/* ============================================================
   BOOT
   ============================================================ */

document.addEventListener("DOMContentLoaded", init);

async function init() {
  bindUI();

  let session;
  try {
    const res = await supabase.auth.getSession();
    if (res.error || !res.data?.session) {
      window.location.replace("/education/login.html");
      return;
    }
    session = res.data.session;
  } catch (e) {
    console.error("[Pumeka Profile] session error:", e);
    window.location.replace("/education/login.html");
    return;
  }

  state.user = session.user;

  try { await loadProfile(); } catch (e) { console.error("[Pumeka Profile] loadProfile:", e); }
  try { await loadSubscriptions(); } catch (e) { console.error("[Pumeka Profile] loadSubscriptions:", e); }

  renderProfile();
  renderSubscriptions();
}

/* ============================================================
   DATA
   ============================================================ */

async function loadProfile() {
  const { data, error } = await supabase
    .from("student_profiles")
    .select("id, full_name, phone, created_at")
    .eq("id", state.user.id)
    .single();
  if (!error) state.profile = data;
}

async function loadSubscriptions() {
  const { data, error } = await supabase
    .from("student_subscriptions")
    .select(`
      id, course_id, status, starts_at, ends_at, created_at,
      medical_courses(course_code, course_name),
      subscription_plans(plan_name, price_ugx, duration_days)
    `)
    .eq("student_id", state.user.id)
    .order("created_at", { ascending: false });
  if (!error) state.subscriptions = data || [];
}

/* ============================================================
   RENDER
   ============================================================ */

function renderProfile() {
  const p = state.profile || {};
  const name = p.full_name || "Student";
  const phone = p.phone || "—";
  const memberSince = p.created_at ? formatDate(p.created_at) : "—";
  const userId = state.user?.id || "—";

  const initials = name.split(" ").filter(Boolean).map(w => w[0]).join("").slice(0, 2).toUpperCase() || "ST";

  $("profileName").textContent = name;
  $("avatarInitials").textContent = initials;

  $("profileFullName").textContent = name;
  $("profilePhone").textContent = phone;
  $("profileMemberSince").textContent = memberSince;
  $("profileUserId").textContent = userId;
  $("profileInitials").textContent = initials;
  $("profileHeroName").textContent = name;

  const activeCount = state.subscriptions.filter(isActive).length;
  const status = $("profileStatus");
  if (status) status.textContent = activeCount > 0 ? "Active learner" : "Student";
}

function renderSubscriptions() {
  const container = $("subscriptionHistory");
  if (!container) return;

  if (!state.subscriptions.length) {
    container.innerHTML = `
      <div class="empty-state compact">
        <strong>No subscriptions yet</strong>
        <p>Subscribe to a course from the dashboard to see your history here.</p>
      </div>`;
    return;
  }

  container.innerHTML = state.subscriptions.map(sub => {
    const course = sub.medical_courses || {};
    const plan = sub.subscription_plans || {};
    const st = normalizeStatus(sub);
    const meta = statusMeta(st);

    const planLine = [plan.plan_name, plan.price_ugx ? formatUGX(plan.price_ugx) : null]
      .filter(Boolean).join(" · ") || "—";

    const dateLine = sub.ends_at
      ? (st === "active" ? "Ends " : "Ended ") + formatDate(sub.ends_at)
      : (sub.starts_at ? "Started " + formatDate(sub.starts_at) : "—");

    return `
      <div class="history-row">
        <div class="history-main">
          <strong>${escapeHTML(course.course_name || "Course")}</strong>
          <span>${escapeHTML(planLine)}</span>
        </div>
        <div class="history-meta">
          <span class="badge ${meta.cls}">${meta.label}</span>
          <small>${escapeHTML(dateLine)}</small>
        </div>
      </div>`;
  }).join("");
}

/* ============================================================
   UI BINDINGS
   ============================================================ */

function bindUI() {
  $("menuBtn")?.addEventListener("click", openDrawer);
  $("sidebarClose")?.addEventListener("click", closeDrawer);
  $("drawerOverlay")?.addEventListener("click", closeDrawer);

  $("profileTrigger")?.addEventListener("click", e => {
    e.stopPropagation();
    toggleDropdown();
  });

  document.addEventListener("click", () => closeDropdown());
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") { closeDrawer(); closeDropdown(); }
  });

  $("logoutButton")?.addEventListener("click", logout);
  $("dropdownLogout")?.addEventListener("click", logout);
  $("notifBtn")?.addEventListener("click", () => toast("You have no new notifications right now."));
}

function openDrawer() {
  $("sidebar")?.classList.add("open");
  $("drawerOverlay")?.classList.add("open");
  $("menuBtn")?.setAttribute("aria-expanded", "true");
}

function closeDrawer() {
  $("sidebar")?.classList.remove("open");
  $("drawerOverlay")?.classList.remove("open");
  $("menuBtn")?.setAttribute("aria-expanded", "false");
}

function toggleDropdown() {
  const dd = $("profileDropdown");
  if (!dd) return;
  const open = !dd.hidden;
  dd.hidden = open;
  $("profileTrigger")?.setAttribute("aria-expanded", String(!open));
}

function closeDropdown() {
  const dd = $("profileDropdown");
  if (!dd) return;
  dd.hidden = true;
  $("profileTrigger")?.setAttribute("aria-expanded", "false");
}

/* ============================================================
   LOGOUT + TOAST
   ============================================================ */

async function logout() {
  const btn = $("logoutButton");
  if (btn) { btn.disabled = true; btn.textContent = "Logging out..."; }
  await supabase.auth.signOut();
  window.location.replace("/education/login.html");
}

let toastTimer;
function toast(message) {
  let node = document.querySelector(".toast");
  if (!node) {
    node = document.createElement("div");
    node.className = "toast";
    document.body.appendChild(node);
  }
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("show"), 2600);
}
