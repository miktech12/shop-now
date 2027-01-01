/* ============================================================
   PUMEKA EDUCATION — STUDENT DASHBOARD
   STEP 3: real learning progress from lesson completions
   ============================================================ */

function showGlobalError(message) {
  let banner = document.getElementById("__pumekaErrorBanner");
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "__pumekaErrorBanner";
    banner.style.cssText = `
      position: fixed; top: 0; left: 0; right: 0;
      background: #b02a2a; color: #fff;
      padding: 12px 16px; font-size: 13px;
      font-family: system-ui, sans-serif;
      z-index: 99999; text-align: center;
      box-shadow: 0 2px 8px rgba(0,0,0,.3);
      line-height: 1.4;
    `;
    document.body.appendChild(banner);
  }
  banner.textContent = "⚠ " + message;
}

window.addEventListener("error", e => {
  console.error("[Pumeka] window.error:", e.message, e.filename, e.lineno);
  showGlobalError(e.message || "Unknown script error");
});
window.addEventListener("unhandledrejection", e => {
  console.error("[Pumeka] unhandledrejection:", e.reason);
  const msg = e.reason?.message || e.reason?.error_description || String(e.reason);
  showGlobalError("Promise rejected: " + msg);
});

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
console.log("[Pumeka] Module loaded, supabase import OK");

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* ============================================================
   HELPERS
   ============================================================ */

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}

function formatUGX(amount) {
  return "UGX " + Number(amount).toLocaleString("en-UG");
}

function formatDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d)) return "";
  return d.toLocaleDateString("en-UG", { day: "numeric", month: "short", year: "numeric" });
}

function showMessage(element, message, type = "error") {
  if (!element) return;
  element.textContent = message;
  element.className = "auth-message " + type;
}

function isSubscriptionCurrentlyActive(sub) {
  if (sub.status !== "active") return false;
  const now = Date.now();
  if (sub.starts_at && new Date(sub.starts_at).getTime() > now) return false;
  if (sub.ends_at && new Date(sub.ends_at).getTime() <= now) return false;
  return true;
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const t = new Date(dateStr);
  if (isNaN(t)) return null;
  const now = new Date();
  return Math.round((t.setHours(0,0,0,0) - now.setHours(0,0,0,0)) / 86400000);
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

function getResourceTypeLabel(type) {
  const m = { notes: "Notes", past_paper: "Past Paper", revision: "Revision",
    practical_guide: "Practical Guide", reference: "Reference", quiz: "Quiz", other: "Other" };
  return m[type] || "Learning Material";
}

function formatFileSize(bytes) {
  const s = Number(bytes);
  if (!s || s <= 0) return "";
  if (s < 1024) return s + " bytes";
  if (s < 1048576) return (s / 1024).toFixed(1) + " KB";
  return (s / 1048576).toFixed(1) + " MB";
}

/* ============================================================
   STATE
   ============================================================ */

const state = {
  user: null, profile: null,
  subscriptions: [],
  availableCourses: [], availablePlans: [],
  librarySubscriptions: [], libraryResources: [],
  selectedLibraryCourse: null,
  selectedCourse: null, selectedPlan: null,
  activity: { weekly: [], streak: null, hasData: false },
  progress: { totalLessons: 0, completedCount: 0, perCourse: [] },
  stats: { activeCount: 0, resourceCount: 0, memberSince: "—" }
};

/* ============================================================
   DOM REFS
   ============================================================ */

const el = {};
function grabDom() {
  const ids = ["sidebar", "drawerOverlay", "menuBtn", "sidebarClose", "profileTrigger",
    "profileDropdown", "notifBtn", "logoutButton", "dropdownLogout", "avatarInitials",
    "profileName", "profileStatus", "studentName", "studentPhone", "statsGrid",
    "myCourses", "courseCatalogue", "subscriptionSection", "selectedCourseName",
    "summaryCourse", "summaryPlan", "summaryPrice", "subscriptionContinue",
    "paymentSection", "paymentAmount", "paymentForm", "paymentProvider",
    "transactionReference", "paymentMessage", "paymentSubmit", "libraryCourse",
    "libraryResourceType", "librarySearch", "libraryYear", "librarySemester",
    "libraryUnit", "libraryResourceList", "weeklyChart",
    "streakMain", "progressList", "performanceBody"];
  ids.forEach(id => { el[id] = document.getElementById(id); });
}

/* ============================================================
   BOOT
   ============================================================ */

console.log("[Pumeka] Registering init");

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

async function init() {
  console.log("[Pumeka] init() running.");
  grabDom();
  try { bindUI(); } catch (e) { console.error("[Pumeka] bindUI:", e); }

  let sessionData, sessionError;
  try {
    const r = await supabase.auth.getSession();
    sessionData = r.data; sessionError = r.error;
  } catch (e) {
    console.error("[Pumeka] getSession threw:", e);
    showGlobalError("Could not check login session: " + e.message);
    return;
  }

  if (sessionError || !sessionData?.session) {
    window.location.replace("/education/login.html");
    return;
  }

  state.user = sessionData.session.user;

  try { await loadProfile(); } catch (e) { console.error("[Pumeka] loadProfile:", e); }
  try { renderProfile(); } catch (e) { console.error("[Pumeka] renderProfile:", e); }

  try { await loadSubscriptions(); } catch (e) { console.error("[Pumeka] loadSubscriptions:", e); }
  try { renderMyCourses(); } catch (e) { console.error("[Pumeka] renderMyCourses:", e); }

  try { await loadCourseCatalogue(); } catch (e) { console.error("[Pumeka] loadCourseCatalogue:", e); }
  try { renderCatalogue(); } catch (e) { console.error("[Pumeka] renderCatalogue:", e); }

  try { await loadLibraryCourses(); } catch (e) { console.error("[Pumeka] loadLibraryCourses:", e); }

  try { await loadStats(); } catch (e) { console.error("[Pumeka] loadStats:", e); }

  /* STEP 3: load progress from course_pages + study_activity */
  try {
    state.progress = await loadProgressData();
    console.log("[Pumeka] progress:", state.progress);
  } catch (e) {
    console.error("[Pumeka] loadProgressData:", e);
    state.progress = { totalLessons: 0, completedCount: 0, perCourse: [] };
  }

  try { renderStats(); } catch (e) { console.error("[Pumeka] renderStats:", e); }
  try { renderProgressCard(state.progress); } catch (e) { console.error("[Pumeka] renderProgressCard:", e); }

  /* STEP 2: load lesson activity from study_activity */
  try {
    const activity = await loadActivityData();
    state.activity = activity;
    console.log("[Pumeka] activity:", activity);
    try { renderWeeklyChart(activity.weekly); } catch (e) { console.error("[Pumeka] renderWeeklyChart:", e); }
    try { renderStreak(activity.streak); } catch (e) { console.error("[Pumeka] renderStreak:", e); }
  } catch (e) {
    console.error("[Pumeka] loadActivityData:", e);
    try { renderWeeklyChart([]); } catch {}
  }
}

/* ============================================================
   UI BINDINGS
   ============================================================ */

function bindUI() {
  el.menuBtn?.addEventListener("click", openDrawer);
  el.sidebarClose?.addEventListener("click", closeDrawer);
  el.drawerOverlay?.addEventListener("click", closeDrawer);
  el.profileTrigger?.addEventListener("click", e => { e.stopPropagation(); toggleDropdown(); });
  el.notifBtn?.addEventListener("click", () => toast("You have no new notifications right now."));
  el.logoutButton?.addEventListener("click", logout);
  el.dropdownLogout?.addEventListener("click", logout);
  document.addEventListener("click", () => closeDropdown());
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") { closeDrawer(); closeDropdown(); }
  });
  document.querySelectorAll(".nav-item[data-section]").forEach(item => {
    item.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
      item.classList.add("active");
      closeDrawer();
    });
  });
  document.querySelectorAll(".bottom-item").forEach(item => {
    item.addEventListener("click", () => {
      document.querySelectorAll(".bottom-item").forEach(n => n.classList.remove("active"));
      item.classList.add("active");
    });
  });
  document.querySelectorAll(".plan-option").forEach(btn => {
    btn.addEventListener("click", () => handlePlanClick(btn));
  });
  el.subscriptionContinue?.addEventListener("click", () => {
    if (!state.selectedCourse || !state.selectedPlan) return;
    openPaymentSection();
  });
  el.paymentForm?.addEventListener("submit", handlePaymentSubmit);
  el.libraryCourse?.addEventListener("change", handleLibraryCourseChange);
  [el.libraryResourceType, el.libraryYear, el.librarySemester, el.libraryUnit].forEach(c => {
    c?.addEventListener("change", renderLibraryResources);
  });
  el.librarySearch?.addEventListener("input", renderLibraryResources);
}

function openDrawer() {
  el.sidebar?.classList.add("open");
  el.drawerOverlay?.classList.add("open");
  el.menuBtn?.setAttribute("aria-expanded", "true");
}
function closeDrawer() {
  el.sidebar?.classList.remove("open");
  el.drawerOverlay?.classList.remove("open");
  el.menuBtn?.setAttribute("aria-expanded", "false");
}
function toggleDropdown() {
  if (!el.profileDropdown) return;
  const isOpen = !el.profileDropdown.hidden;
  el.profileDropdown.hidden = isOpen;
  el.profileTrigger?.setAttribute("aria-expanded", String(!isOpen));
}
function closeDropdown() {
  if (!el.profileDropdown) return;
  el.profileDropdown.hidden = true;
  el.profileTrigger?.setAttribute("aria-expanded", "false");
}

/* ============================================================
   PROFILE
   ============================================================ */

async function loadProfile() {
  const { data, error } = await supabase
    .from("student_profiles")
    .select("id, full_name, phone, created_at")
    .eq("id", state.user.id)
    .single();
  if (error) { console.error("[Pumeka] profile error:", error); state.profile = null; return; }
  state.profile = data;
}

function renderProfile() {
  const profile = state.profile || {};
  const fullName = profile.full_name || "Student";
  const phone = profile.phone || "Not set";
  if (el.studentName) el.studentName.textContent = fullName;
  if (el.studentPhone) el.studentPhone.textContent = phone;
  if (el.profileName) el.profileName.textContent = fullName;
  const initials = fullName.split(" ").filter(Boolean).map(w => w[0]).join("").slice(0, 2).toUpperCase();
  if (el.avatarInitials) el.avatarInitials.textContent = initials || "ST";
  if (el.profileStatus) {
    const activeSub = state.subscriptions.find(isSubscriptionCurrentlyActive);
    el.profileStatus.textContent = activeSub ? "Active learner" : "Student";
  }
}

/* ============================================================
   SUBSCRIPTIONS
   ============================================================ */

async function loadSubscriptions() {
  const { data, error } = await supabase
    .from("student_subscriptions")
    .select(`
      id, course_id, status, starts_at, ends_at, created_at,
      medical_courses(id, course_code, course_name),
      subscription_plans(plan_name, price_ugx, duration_days)
    `)
    .eq("student_id", state.user.id)
    .order("created_at", { ascending: false });
  if (error) { console.error("[Pumeka] subs error:", error); state.subscriptions = []; return; }
  state.subscriptions = data || [];
}

function renderMyCourses() {
  if (!el.myCourses) return;
  if (!state.subscriptions.length) {
    el.myCourses.innerHTML = `
      <div class="empty-state">
        <strong>No subscribed courses yet</strong>
        <p>Choose a medical course below and select a subscription plan to get started.</p>
      </div>`;
    return;
  }
  el.myCourses.innerHTML = state.subscriptions.map(sub => {
    const course = sub.medical_courses || {};
    const plan = sub.subscription_plans || {};
    const status = normalizeStatus(sub);
    const meta = statusMeta(status);
    const expiry = sub.ends_at ? formatDate(sub.ends_at) : "";
    const remaining = daysUntil(sub.ends_at);
    const isActive = status === "active";
    const expiryText = expiry
      ? (isActive
          ? (remaining !== null && remaining >= 0 ? `${remaining} day${remaining === 1 ? "" : "s"} left` : "Expiring soon")
          : `Ended ${expiry}`)
      : "";
    const btn = isActive
      ? `<a class="btn btn-dark" href="/education/my-course.html?course=${encodeURIComponent(sub.course_id)}">Continue →</a>`
      : `<a class="btn btn-lime" href="#explore-courses">Renew</a>`;
    return `
      <article class="course-card">
        <div class="course-cover">
          <span class="course-cover-initial">${escapeHTML((course.course_name || "P")[0].toUpperCase())}</span>
        </div>
        <div class="course-body">
          <span class="course-cat">${escapeHTML(course.course_code || "Course")}</span>
          <h3 class="course-name">${escapeHTML(course.course_name || "Medical Course")}</h3>
          <div class="course-meta">
            <span class="badge ${meta.cls}">${meta.label}</span>
            ${plan.plan_name ? `<span>${escapeHTML(plan.plan_name)} plan</span>` : ""}
          </div>
          <div class="course-foot">
            <span class="course-expiry">${escapeHTML(expiryText)}</span>
            ${btn}
          </div>
        </div>
      </article>`;
  }).join("");
}

/* ============================================================
   COURSE CATALOGUE
   ============================================================ */

async function loadCourseCatalogue() {
  if (!el.courseCatalogue) return;
  const coursesRes = await supabase
    .from("medical_courses")
    .select("id, course_code, course_name, description")
    .eq("is_available", true)
    .order("course_name");
  if (coursesRes.error) {
    console.error("[Pumeka] catalogue error:", coursesRes.error);
    el.courseCatalogue.innerHTML = `<div class="empty-state"><strong>Could not load courses</strong><p>Please refresh the page.</p></div>`;
    return;
  }
  const plansRes = await supabase
    .from("subscription_plans")
    .select("id, plan_code, plan_name, price_ugx, duration_days")
    .eq("is_available", true)
    .order("price_ugx");
  if (plansRes.error) console.error("[Pumeka] plans error:", plansRes.error);
  state.availableCourses = coursesRes.data || [];
  state.availablePlans = plansRes.data || [];
  renderPlans();
}

function renderCatalogue() {
  if (!el.courseCatalogue) return;
  if (!state.availableCourses.length) {
    el.courseCatalogue.innerHTML = `<div class="empty-state"><strong>No courses available</strong><p>Check back soon.</p></div>`;
    return;
  }
  el.courseCatalogue.innerHTML = state.availableCourses.map(course => `
    <article class="course-card">
      <div class="course-cover">
        <span class="course-cover-initial">${escapeHTML((course.course_name || "P")[0].toUpperCase())}</span>
      </div>
      <div class="course-body">
        <span class="course-cat">${escapeHTML(course.course_code || "Course")}</span>
        <h3 class="course-name">${escapeHTML(course.course_name)}</h3>
        <p class="course-desc">${escapeHTML(course.description || "Access learning resources and revision materials.")}</p>
        <div class="course-foot">
          <span class="course-expiry"></span>
          <button type="button" class="btn btn-dark" data-course-id="${escapeHTML(course.id)}">View Subscription</button>
        </div>
      </div>
    </article>
  `).join("");
  el.courseCatalogue.querySelectorAll("[data-course-id]").forEach(btn => {
    btn.addEventListener("click", () => {
      const course = state.availableCourses.find(c => c.id === btn.dataset.courseId);
      if (course) selectCourse(course);
    });
  });
}

/* ============================================================
   SELECT COURSE + PLANS
   ============================================================ */

function selectCourse(course) {
  state.selectedCourse = course;
  state.selectedPlan = null;
  if (!el.subscriptionSection) return;
  el.subscriptionSection.hidden = false;
  if (el.selectedCourseName) el.selectedCourseName.textContent = course.course_name;
  if (el.summaryCourse) el.summaryCourse.textContent = course.course_name;
  if (el.summaryPlan) el.summaryPlan.textContent = "None";
  if (el.summaryPrice) el.summaryPrice.textContent = "UGX 0";
  document.querySelectorAll(".plan-option").forEach(b => b.classList.remove("selected"));
  hidePaymentSection();
  updateContinueButton();
  el.subscriptionSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderPlans() {
  document.querySelectorAll(".plan-option").forEach(button => {
    const plan = state.availablePlans.find(item => item.plan_code === button.dataset.plan);
    if (!plan) { button.disabled = true; button.style.display = "none"; return; }
    button.style.display = "flex";
    button.disabled = false;
    const price = button.querySelector("strong");
    const dur = button.querySelector("small");
    if (price) price.textContent = formatUGX(plan.price_ugx);
    if (dur) dur.textContent = `${plan.duration_days} days of access`;
  });
}

function handlePlanClick(button) {
  if (!state.selectedCourse) return;
  const plan = state.availablePlans.find(item => item.plan_code === button.dataset.plan);
  if (!plan) return;
  state.selectedPlan = plan;
  hidePaymentSection();
  document.querySelectorAll(".plan-option").forEach(b => b.classList.remove("selected"));
  button.classList.add("selected");
  if (el.summaryCourse) el.summaryCourse.textContent = state.selectedCourse.course_name;
  if (el.summaryPlan) el.summaryPlan.textContent = plan.plan_name;
  if (el.summaryPrice) el.summaryPrice.textContent = formatUGX(plan.price_ugx);
  updateContinueButton();
}

function updateContinueButton() {
  if (!el.subscriptionContinue) return;
  if (state.selectedCourse && state.selectedPlan) {
    el.subscriptionContinue.disabled = false;
    el.subscriptionContinue.textContent = "Continue to Payment";
  } else {
    el.subscriptionContinue.disabled = true;
    el.subscriptionContinue.textContent = "Select a plan to continue";
  }
}

function hidePaymentSection() {
  if (el.paymentSection) el.paymentSection.hidden = true;
  if (el.paymentForm) el.paymentForm.reset();
  if (el.paymentMessage) { el.paymentMessage.textContent = ""; el.paymentMessage.className = "auth-message"; }
}

function openPaymentSection() {
  if (!state.selectedCourse || !state.selectedPlan) return;
  if (!el.paymentSection) return;
  if (el.paymentAmount) el.paymentAmount.textContent = formatUGX(state.selectedPlan.price_ugx);
  el.paymentSection.hidden = false;
  el.paymentSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ============================================================
   PAYMENT SUBMIT
   ============================================================ */

async function handlePaymentSubmit(event) {
  event.preventDefault();
  if (!state.selectedCourse || !state.selectedPlan) {
    showMessage(el.paymentMessage, "Please select a course and plan first.");
    return;
  }
  const provider = el.paymentProvider?.value;
  const reference = el.transactionReference?.value.trim();
  if (!provider) return showMessage(el.paymentMessage, "Please select the network you used.");
  if (!/^[A-Za-z0-9\-_]{4,64}$/.test(reference)) {
    return showMessage(el.paymentMessage, "Transaction reference must be 4–64 letters, numbers, dashes or underscores.");
  }
  try {
    if (el.paymentSubmit) { el.paymentSubmit.disabled = true; el.paymentSubmit.textContent = "Submitting..."; }
    showMessage(el.paymentMessage, "Submitting your payment details...");
    const { data, error } = await supabase.functions.invoke("student-submit-payment", {
      body: {
        course_id: state.selectedCourse.id,
        plan_id: state.selectedPlan.id,
        payment_provider: provider,
        transaction_reference: reference
      }
    });
    if (error) throw new Error(data?.error || error.message || "Payment submission failed.");
    if (!data?.success) throw new Error(data?.error || "Payment submission failed.");
    showMessage(el.paymentMessage, data.message || "Payment submitted. Awaiting administrator verification.", "success");
    el.paymentForm.reset();
    await loadSubscriptions();
    await loadLibraryCourses();
    await loadStats();
    renderMyCourses();
    renderProfile();
    renderStats();
  } catch (e) {
    showMessage(el.paymentMessage, e.message || "Could not submit payment.");
  } finally {
    if (el.paymentSubmit) { el.paymentSubmit.disabled = false; el.paymentSubmit.textContent = "Submit Payment for Verification"; }
  }
}

/* ============================================================
   LEARNING LIBRARY
   ============================================================ */

async function loadLibraryCourses() {
  if (!el.libraryCourse || !el.libraryResourceList) return;
  el.libraryResourceList.innerHTML = `<p class="library-loading">Loading your learning library…</p>`;
  const { data, error } = await supabase
    .from("student_subscriptions")
    .select(`id, course_id, status, starts_at, ends_at, medical_courses(id, course_name)`)
    .eq("student_id", state.user.id)
    .eq("status", "active");
  if (error) {
    console.error("[Pumeka] library subs error:", error);
    el.libraryResourceList.innerHTML = `<p class="library-message">Could not load your subscribed courses.</p>`;
    return;
  }
  state.librarySubscriptions = (data || []).filter(isSubscriptionCurrentlyActive);
  const map = new Map();
  state.librarySubscriptions.forEach(s => { if (s.medical_courses?.id) map.set(s.medical_courses.id, s.medical_courses); });
  const courses = Array.from(map.values());
  if (!courses.length) {
    el.libraryCourse.innerHTML = `<option value="">No active subscriptions</option>`;
    el.libraryResourceList.innerHTML = `<div class="library-empty"><h3>Your learning library is waiting</h3><p>Subscribe to a medical course to access its notes, past papers and revision materials.</p></div>`;
    return;
  }
  el.libraryCourse.innerHTML = `<option value="">Select your course</option>` +
    courses.map(c => `<option value="${escapeHTML(c.id)}">${escapeHTML(c.course_name)}</option>`).join("");
  if (courses.length === 1) {
    el.libraryCourse.value = courses[0].id;
    await loadLibraryResources(courses[0].id);
  } else {
    el.libraryResourceList.innerHTML = `<p class="library-empty">Select a course to view its learning materials.</p>`;
  }
}

function resetLibraryFilters() {
  if (el.libraryResourceType) el.libraryResourceType.value = "";
  if (el.librarySearch) el.librarySearch.value = "";
  if (el.libraryYear) el.libraryYear.value = "";
  if (el.librarySemester) el.librarySemester.value = "";
  if (el.libraryUnit) el.libraryUnit.value = "";
}

async function handleLibraryCourseChange() {
  const courseId = el.libraryCourse?.value;
  resetLibraryFilters();
  if (!courseId) {
    state.selectedLibraryCourse = null;
    state.libraryResources = [];
    if (el.libraryResourceList) el.libraryResourceList.innerHTML = `<p class="library-empty">Select a course to view its materials.</p>`;
    return;
  }
  await loadLibraryResources(courseId);
}

async function loadLibraryResources(courseId) {
  if (!courseId || !el.libraryResourceList) return;
  state.selectedLibraryCourse = courseId;
  state.libraryResources = [];
  el.libraryResourceList.innerHTML = `<p class="library-loading">Loading learning materials…</p>`;
  const { data, error } = await supabase
    .from("learning_resources")
    .select(`id, course_id, title, description, resource_type, academic_year, semester, unit, topic, storage_path, file_size_bytes, mime_type, created_at`)
    .eq("course_id", courseId)
    .eq("is_published", true)
    .order("created_at", { ascending: false });
  if (error) {
    console.error("[Pumeka] resources error:", error);
    el.libraryResourceList.innerHTML = `<p class="library-message">Could not load learning materials. Please try again.</p>`;
    return;
  }
  state.libraryResources = data || [];
  populateLibraryFilters();
  renderLibraryResources();
}

function populateLibraryFilters() {
  const uniq = key => [...new Set(state.libraryResources.map(r => r[key]).filter(Boolean))].sort();
  if (el.libraryYear) {
    el.libraryYear.innerHTML = `<option value="">All academic years</option>` +
      uniq("academic_year").map(y => `<option value="${escapeHTML(y)}">${escapeHTML(y)}</option>`).join("");
  }
  if (el.librarySemester) {
    el.librarySemester.innerHTML = `<option value="">All semesters</option>` +
      uniq("semester").map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join("");
  }
  if (el.libraryUnit) {
    el.libraryUnit.innerHTML = `<option value="">All units</option>` +
      uniq("unit").map(u => `<option value="${escapeHTML(u)}">${escapeHTML(u)}</option>`).join("");
  }
}

function getFilteredLibraryResources() {
  let f = [...state.libraryResources];
  const type = el.libraryResourceType?.value || "";
  const search = el.librarySearch?.value?.trim().toLowerCase() || "";
  const year = el.libraryYear?.value || "";
  const sem = el.librarySemester?.value || "";
  const unit = el.libraryUnit?.value || "";
  if (type) f = f.filter(r => r.resource_type === type);
  if (year) f = f.filter(r => String(r.academic_year) === year);
  if (sem) f = f.filter(r => String(r.semester) === sem);
  if (unit) f = f.filter(r => r.unit === unit);
  if (search) f = f.filter(r => [r.title, r.description, r.topic, r.unit, r.academic_year, r.semester].join(" ").toLowerCase().includes(search));
  return f;
}

function renderLibraryResources() {
  if (!el.libraryResourceList) return;
  const resources = getFilteredLibraryResources();
  if (!resources.length) {
    el.libraryResourceList.innerHTML = `<div class="library-empty"><h3>No materials found</h3><p>There are no resources matching your selection. Try changing your filters or search.</p></div>`;
    return;
  }
  el.libraryResourceList.innerHTML = resources.map(r => {
    const typeLabel = getResourceTypeLabel(r.resource_type);
    const meta = [r.academic_year, r.semester, r.unit, r.topic].filter(Boolean);
    const size = formatFileSize(r.file_size_bytes);
    return `
      <article class="library-resource">
        <div class="library-resource-type">${escapeHTML(typeLabel)}</div>
        <div class="library-resource-content">
          <h3>${escapeHTML(r.title)}</h3>
          ${r.description ? `<p>${escapeHTML(r.description)}</p>` : ""}
          ${meta.length ? `<div class="library-resource-meta">${meta.map(m => `<span>${escapeHTML(m)}</span>`).join("")}</div>` : ""}
          ${size ? `<small>${escapeHTML(size)}</small>` : ""}
          <div class="library-resource-actions">
            <button type="button" class="library-open-button" data-resource-id="${escapeHTML(r.id)}" data-resource-action="open">Open Resource</button>
            <button type="button" class="library-download-button" data-resource-id="${escapeHTML(r.id)}" data-resource-action="download">Download</button>
          </div>
        </div>
      </article>`;
  }).join("");
  el.libraryResourceList.querySelectorAll("[data-resource-action]").forEach(btn => {
    btn.addEventListener("click", () => handleResourceAction(btn));
  });
}

async function handleResourceAction(button) {
  const resourceId = button.dataset.resourceId;
  const action = button.dataset.resourceAction;
  const resource = state.libraryResources.find(r => r.id === resourceId);
  if (!resource?.storage_path) return alert("This resource is currently unavailable.");
  let newWindow = null;
  if (action === "open") {
    newWindow = window.open("about:blank", "_blank");
    if (!newWindow) return alert("Please allow pop-ups to open learning materials.");
    newWindow.document.write(`<!DOCTYPE html><html><head><title>Opening resource...</title><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="font-family:Arial;padding:30px;text-align:center;"><p>Opening your learning material...</p></body></html>`);
    newWindow.document.close();
  }
  const orig = button.textContent;
  button.disabled = true;
  button.textContent = action === "download" ? "Preparing download..." : "Opening...";
  try {
    const { data, error } = await supabase.storage
      .from("learning-materials")
      .createSignedUrl(resource.storage_path, 300, action === "download" ? { download: true } : {});
    if (error || !data?.signedUrl) throw new Error(error?.message || "Could not create a secure resource link.");
    if (action === "open") {
      newWindow.location.href = data.signedUrl;
    } else {
      const link = document.createElement("a");
      link.href = data.signedUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  } catch (e) {
    console.error("[Pumeka] resource error:", e);
    if (newWindow && !newWindow.closed) newWindow.close();
    alert(e.message || "Could not open this resource. Please try again.");
  } finally {
    button.disabled = false;
    button.textContent = orig;
  }
}

/* ============================================================
   STATS
   ============================================================ */

async function loadStats() {
  const activeSubs = state.subscriptions.filter(isSubscriptionCurrentlyActive);
  let resourceCount = 0;
  if (activeSubs.length > 0) {
    const ids = activeSubs.map(s => s.course_id).filter(Boolean);
    if (ids.length) {
      const { count, error } = await supabase
        .from("learning_resources")
        .select("*", { count: "exact", head: true })
        .in("course_id", ids)
        .eq("is_published", true);
      if (!error) resourceCount = count || 0;
    }
  }
  let memberSince = "—";
  if (state.profile?.created_at) {
    const d = new Date(state.profile.created_at);
    if (!isNaN(d)) memberSince = d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
  }
  state.stats = { activeCount: activeSubs.length, resourceCount, memberSince };
}

function renderStats() {
  if (!el.statsGrid) return;
  const s = state.stats;
  const p = state.progress || { totalLessons: 0, completedCount: 0 };

  let studyProgressLabel = "None";
  let studyProgressDetail = "Complete lessons to see progress.";
  if (p.totalLessons > 0) {
    const pct = Math.round((p.completedCount / p.totalLessons) * 100);
    studyProgressLabel = pct + "%";
    studyProgressDetail = `${p.completedCount} of ${p.totalLessons} lesson${p.totalLessons === 1 ? "" : "s"} completed.`;
  }

  const cards = [
    {
      icon: "▤",
      value: s.activeCount > 0 ? s.activeCount : null,
      emptyText: "None",
      label: "My Courses",
      desc: "Subscribed and currently active."
    },
    {
      icon: "▣",
      value: s.resourceCount > 0 ? s.resourceCount : null,
      emptyText: "None",
      label: "Learning Resources",
      desc: "Available materials across your courses."
    },
    {
      icon: "✓",
      value: p.completedCount > 0 ? p.completedCount : null,
      emptyText: "None yet",
      label: "Lessons Completed",
      desc: "Lessons you have marked as complete."
    },
    {
      icon: "◈",
      value: studyProgressLabel,
      isText: true,
      label: "Study Progress",
      desc: studyProgressDetail
    }
  ];

  el.statsGrid.innerHTML = cards.map(c => `
    <article class="stat-card">
      <div class="stat-top"><span class="stat-icon" aria-hidden="true">${c.icon}</span></div>
      <div class="stat-value ${c.isText ? "stat-value-text" : ""} ${c.value === null ? "empty" : ""}">${c.value === null ? c.emptyText : escapeHTML(String(c.value))}</div>
      <div class="stat-label">${c.label}</div>
      <div class="stat-desc">${escapeHTML(c.desc)}</div>
    </article>
  `).join("");
}

/* ============================================================
   STEP 3: LOAD PROGRESS FROM course_pages + study_activity
   ============================================================ */

async function loadProgressData() {
  const activeSubs = state.subscriptions.filter(s =>
    isSubscriptionCurrentlyActive(s) && s.course_id
  );

  /* Dedupe courses (in case of renewals) */
  const seenCourses = new Set();
  const uniqueSubs = activeSubs.filter(s => {
    if (seenCourses.has(s.course_id)) return false;
    seenCourses.add(s.course_id);
    return true;
  });

  const courseIds = uniqueSubs.map(s => s.course_id);
  if (!courseIds.length) {
    return { totalLessons: 0, completedCount: 0, perCourse: [] };
  }

  /* Query published course_pages + completions in parallel */
  const [pagesRes, completionsRes] = await Promise.all([
    supabase
      .from("course_pages")
      .select("id, course_id")
      .in("course_id", courseIds)
      .eq("is_published", true),
    supabase
      .from("study_activity")
      .select("page_id, course_id")
      .eq("student_id", state.user.id)
      .eq("activity_type", "lesson_complete")
  ]);

  if (pagesRes.error) console.warn("[Pumeka] pages query error:", pagesRes.error);
  if (completionsRes.error) console.warn("[Pumeka] completions query error:", completionsRes.error);

  const allPages = pagesRes.data || [];
  const completions = completionsRes.data || [];

  /* Total published lessons per course */
  const totalsPerCourse = {};
  allPages.forEach(p => {
    totalsPerCourse[p.course_id] = (totalsPerCourse[p.course_id] || 0) + 1;
  });

  /* Distinct completed page_ids */
  const completedPageIds = new Set();
  const completedByCourse = {};
  completions.forEach(c => {
    completedPageIds.add(c.page_id);
    if (c.course_id) {
      if (!completedByCourse[c.course_id]) completedByCourse[c.course_id] = new Set();
      completedByCourse[c.course_id].add(c.page_id);
    }
  });

  /* Per-course progress (only courses with at least one published lesson) */
  const perCourse = uniqueSubs.map(sub => {
    const course = sub.medical_courses || {};
    const total = totalsPerCourse[sub.course_id] || 0;
    const done = completedByCourse[sub.course_id]?.size || 0;
    return {
      courseId: sub.course_id,
      courseName: course.course_name || "Course",
      completed: done,
      total: total,
      percent: total > 0 ? Math.round((done / total) * 100) : 0
    };
  }).filter(c => c.total > 0);

  const totalLessons = Object.values(totalsPerCourse).reduce((a, b) => a + b, 0);

  return {
    totalLessons,
    completedCount: completedPageIds.size,
    perCourse
  };
}

function renderProgressCard(progressData) {
  if (!el.progressList) return;

  if (!progressData || !progressData.perCourse || !progressData.perCourse.length) {
    el.progressList.innerHTML = `
      <div class="empty-state compact">
        <strong>No lessons to track yet</strong>
        <p>Open a course from My Learning and complete lessons to see your progress.</p>
      </div>`;
    return;
  }

  el.progressList.innerHTML = progressData.perCourse.map(c => {
    const percent = c.percent;
    return `
      <div class="progress-row">
        <div class="progress-row-head">
          <strong>${escapeHTML(c.courseName)}</strong>
          <span>${c.completed} / ${c.total} lesson${c.total === 1 ? "" : "s"}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${percent > 0 ? "lime" : ""}" style="width:${percent}%"></div>
        </div>
      </div>`;
  }).join("");
}

/* ============================================================
   STEP 2: LOAD LESSON ACTIVITY (weekly chart + streak)
   ============================================================ */

async function loadActivityData() {
  if (!state.user) return { weekly: [], streak: null, hasData: false };
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  const since = new Date();
  since.setDate(since.getDate() - 6);
  const sinceStr = since.toISOString().slice(0, 10);

  const { data: recent, error: recentErr } = await supabase
    .from("study_activity")
    .select("activity_date, page_id, activity_type")
    .eq("student_id", state.user.id)
    .gte("activity_date", sinceStr);

  if (recentErr) {
    console.warn("[Pumeka] activity load error:", recentErr);
    return { weekly: [], streak: null, hasData: false };
  }

  /* Distinct lessons per day */
  const dayPageSets = new Map();
  (recent || []).forEach(row => {
    const key = row.activity_date;
    if (!dayPageSets.has(key)) dayPageSets.set(key, new Set());
    dayPageSets.get(key).add(row.page_id);
  });

  const counts = days.reduce((acc, d) => ({ ...acc, [d]: 0 }), {});
  dayPageSets.forEach((pages, dateStr) => {
    const d = new Date(dateStr + "T00:00:00");
    if (isNaN(d)) return;
    const idx = (d.getDay() + 6) % 7;
    counts[days[idx]] = (counts[days[idx]] || 0) + pages.size;
  });

  const weekly = days.map(day => ({ day, count: counts[day] || 0 }));
  const hasData = (recent || []).length > 0;

  /* Streak: last 60 days */
  const streakSince = new Date();
  streakSince.setDate(streakSince.getDate() - 59);
  const streakSinceStr = streakSince.toISOString().slice(0, 10);

  const { data: streakRows } = await supabase
    .from("study_activity")
    .select("activity_date")
    .eq("student_id", state.user.id)
    .gte("activity_date", streakSinceStr);

  const allDates = new Set((streakRows || []).map(r => r.activity_date));

  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().slice(0, 10);

  let cursor = new Date(today);
  if (!allDates.has(todayStr) && allDates.has(yesterdayStr)) cursor = yesterday;

  let streakCount = 0;
  let check = new Date(cursor);
  while (allDates.has(check.toISOString().slice(0, 10)) && streakCount < 365) {
    streakCount++;
    check.setDate(check.getDate() - 1);
  }

  const sevenDays = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    sevenDays.push({
      label: days[(d.getDay() + 6) % 7],
      done: allDates.has(key),
      today: key === todayStr
    });
  }

  return { weekly, streak: { count: streakCount, days: sevenDays }, hasData };
}

/* ============================================================
   STEP 2: WEEKLY CHART
   ============================================================ */

function renderWeeklyChart(weeklyData) {
  if (!el.weeklyChart || typeof Chart === "undefined") return;

  const valid = Array.isArray(weeklyData) && weeklyData.length === 7;
  const hasData = valid && weeklyData.some(d => d.count > 0);
  const labels = valid ? weeklyData.map(d => d.day) : ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  const values = valid ? weeklyData.map(d => d.count) : [0,0,0,0,0,0,0];

  const card = el.weeklyChart.closest(".card");
  const badge = card?.querySelector(".badge");
  if (badge) {
    badge.textContent = hasData ? "This week" : "No data yet";
    badge.className = "badge " + (hasData ? "badge-active" : "badge-muted");
  }

  const ctx = el.weeklyChart.getContext("2d");
  if (el.weeklyChart._chart) el.weeklyChart._chart.destroy();

  el.weeklyChart._chart = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [{
        label: "Lessons opened",
        data: values,
        borderColor: "#101114",
        backgroundColor: "rgba(223,255,0,.22)",
        fill: true, tension: 0.4, pointRadius: 4,
        pointBackgroundColor: "#dfff00",
        pointBorderColor: "#101114",
        pointBorderWidth: 2, borderWidth: 2
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#101114",
          titleFont: { family: "Plus Jakarta Sans", size: 12 },
          bodyFont: { family: "Plus Jakarta Sans", size: 12 },
          padding: 10, cornerRadius: 8, displayColors: false,
          callbacks: { label: c => `Lessons opened: ${c.parsed.y}` }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: "#8a909e", font: { family: "Plus Jakarta Sans", size: 11 } } },
        y: {
          beginAtZero: true,
          suggestedMax: hasData ? undefined : 5,
          ticks: { precision: 0, stepSize: 1, color: "#8a909e", maxTicksLimit: 5, font: { family: "Plus Jakarta Sans", size: 11 } },
          grid: { color: "#eceef2" }
        }
      }
    }
  });
}

/* ============================================================
   STEP 2: STREAK
   ============================================================ */

function renderStreak(streak) {
  if (!el.streakMain) return;
  if (!streak || streak.count === 0) return;
  el.streakMain.innerHTML = `
    <div class="streak-number">
      <strong>${streak.count}</strong>
      <span>day${streak.count === 1 ? "" : "s"} streak</span>
    </div>
    <div class="streak-days">
      ${streak.days.map(d => `
        <div class="streak-day">
          <span class="streak-dot ${d.done ? "done" : ""} ${d.today ? "today" : ""}">${d.done ? "✓" : ""}</span>
          <span>${d.label}</span>
        </div>
      `).join("")}
    </div>
    <p style="font-size:.76rem;color:var(--text-3);margin:0;">
      Keep learning every day to build consistency.
    </p>
  `;
}

/* ============================================================
   LOGOUT + TOAST
   ============================================================ */

async function logout() {
  if (el.logoutButton) { el.logoutButton.disabled = true; el.logoutButton.textContent = "Logging out..."; }
  await supabase.auth.signOut();
  window.location.replace("/education/login.html");
}

let toastTimer;
function toast(message) {
  let node = document.querySelector(".toast");
  if (!node) { node = document.createElement("div"); node.className = "toast"; document.body.appendChild(node); }
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("show"), 2600);
}
